/**
 * VM de estado de RoomLink.
 *
 * Vive en su propio grupo de recursos y con su propio estado de Terraform para
 * poder crearla y destruirla sin tocar producción. Aloja:
 *   - MySQL 8.4 con la base `roomlink_monitor` (que deja de vivir en la VM de
 *     la app, para que su historia sobreviva a una caída),
 *   - el servicio `roomlink-status` (página pública de estado, panel por token
 *     e ingesta),
 *   - el programador que sondea producción y corre las suites de monitoreo.
 */

resource "random_string" "suffix" {
  length  = 6
  special = false
  upper   = false
}

locals {
  dns_label = "${var.project}-${var.environment}-${random_string.suffix.result}"
  fqdn      = "${local.dns_label}.${var.location}.cloudapp.azure.com"
  name      = "${var.project}-${var.environment}"
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${local.name}"
  location = var.location

  tags = {
    project     = var.project
    environment = var.environment
  }
}

resource "azurerm_virtual_network" "main" {
  name                = "vnet-${local.name}"
  address_space       = ["10.20.0.0/16"]
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

resource "azurerm_subnet" "main" {
  name                 = "snet-${local.name}"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = ["10.20.1.0/24"]
}

resource "azurerm_public_ip" "vm" {
  name                = "pip-${local.name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  allocation_method   = "Static"
  sku                 = "Standard"
  domain_name_label   = local.dns_label
}

resource "azurerm_network_security_group" "vm" {
  name                = "nsg-${local.name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name

  security_rule {
    name                       = "http"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "80"
    source_address_prefix      = "Internet"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "https"
    priority                   = 110
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "443"
    source_address_prefix      = "Internet"
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "ssh"
    priority                   = 120
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = var.ssh_source_address
    destination_address_prefix = "*"
  }

  # MySQL solo para producción, que escribe aquí su bitácora. Nunca a Internet:
  # el puerto queda abierto a una sola IP y la conexión exige TLS.
  security_rule {
    name                       = "mysql-desde-produccion"
    priority                   = 130
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "3306"
    source_address_prefix      = var.prod_public_ip
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "deny-resto-entrante"
    priority                   = 4000
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "*"
    source_port_range          = "*"
    destination_port_range     = "*"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }
}

resource "azurerm_network_interface" "vm" {
  name                = "nic-${local.name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name

  ip_configuration {
    name                          = "internal"
    subnet_id                     = azurerm_subnet.main.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.vm.id
  }
}

resource "azurerm_network_interface_security_group_association" "vm" {
  network_interface_id      = azurerm_network_interface.vm.id
  network_security_group_id = azurerm_network_security_group.vm.id
}

resource "azurerm_linux_virtual_machine" "status" {
  name                            = "vm-${local.name}"
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  size                            = var.vm_size
  admin_username                  = var.admin_username
  disable_password_authentication = true

  network_interface_ids = [azurerm_network_interface.vm.id]

  admin_ssh_key {
    username   = var.admin_username
    public_key = var.admin_ssh_public_key
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = var.vm_image_sku
    version   = "latest"
  }

  custom_data = base64encode(<<-EOF
    #!/bin/bash
    set -euo pipefail

    # 2 GiB de swap: misma razón que en producción, la VM tiene 1 GiB de RAM.
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab

    apt-get update -y
    apt-get install -y ca-certificates curl gnupg debian-keyring debian-archive-keyring apt-transport-https git

    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y nodejs docker.io

    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -y
    apt-get install -y caddy

    systemctl enable --now docker

    # Script de inicialización: crea la base y el usuario de monitoreo. Igual
    # que infra/mysql/init-monitor.sql, pero exigiendo TLS porque aquí el
    # usuario se conecta desde la otra VM.
    mkdir -p /opt/roomlink-status/initdb
    cat > /opt/roomlink-status/initdb/init-monitor.sql <<'INITSQL'
    CREATE DATABASE IF NOT EXISTS roomlink_monitor
      CHARACTER SET utf8mb4
      COLLATE utf8mb4_0900_ai_ci;
    CREATE USER IF NOT EXISTS 'roomlink_monitor'@'%'
      IDENTIFIED BY '${var.mysql_monitor_password}' REQUIRE SSL;
    GRANT SELECT, INSERT, UPDATE, DELETE ON roomlink_monitor.* TO 'roomlink_monitor'@'%';
    GRANT CREATE, ALTER, DROP, INDEX, REFERENCES ON roomlink_monitor.* TO 'roomlink_monitor'@'%';
    GRANT CREATE VIEW, SHOW VIEW ON roomlink_monitor.* TO 'roomlink_monitor'@'%';
    FLUSH PRIVILEGES;
    INITSQL

    # MySQL escucha en todas las interfaces porque producción escribe desde la
    # otra VM; quien lo restringe es el NSG, que solo deja pasar esa IP.
    docker volume create roomlink_monitor_data
    docker run -d --name roomlink-monitor-mysql --restart unless-stopped \
      -p 3306:3306 \
      -e MYSQL_ROOT_PASSWORD='${var.mysql_root_password}' \
      -e MYSQL_DATABASE='roomlink_monitor' \
      -v roomlink_monitor_data:/var/lib/mysql \
      -v /opt/roomlink-status/initdb:/docker-entrypoint-initdb.d:ro \
      mysql:8.4 --innodb-buffer-pool-size=128M --log-bin-trust-function-creators=1

    mkdir -p /opt/roomlink-status
    chown -R ${var.admin_username}:${var.admin_username} /opt/roomlink-status

    cat > /opt/roomlink-status/.env <<ENVFILE
    NODE_ENV=production
    STATUS_PORT=3100
    MONITOR_DB_HOST=127.0.0.1
    MONITOR_DB_PORT=3306
    MONITOR_DB_USER=roomlink_monitor
    MONITOR_DB_PASSWORD=${var.mysql_monitor_password}
    MONITOR_DB_NAME=roomlink_monitor
    # El usuario se crea con REQUIRE SSL para que la conexión de producción vaya
    # cifrada; esa exigencia aplica también a la conexión local a través del
    # puente de Docker, así que este servicio también usa TLS.
    MONITOR_DB_SSL=true
    MONITOR_INGEST_TOKEN=${var.monitor_ingest_token}
    MONITOR_ADMIN_TOKEN=${var.monitor_admin_token}
    ROOMLINK_BASE_URL=${var.roomlink_base_url}
    ENVFILE
    chown ${var.admin_username}:${var.admin_username} /opt/roomlink-status/.env
    chmod 600 /opt/roomlink-status/.env

    cat > /etc/systemd/system/roomlink-status.service <<SERVICE
    [Unit]
    Description=RoomLink · pagina de estado, panel de monitoreo y programador
    After=network.target docker.service

    [Service]
    Type=simple
    User=${var.admin_username}
    WorkingDirectory=/opt/roomlink-status/current
    EnvironmentFile=/opt/roomlink-status/.env
    ExecStart=/usr/bin/node dist/src/status-server.js
    Restart=always
    RestartSec=5

    [Install]
    WantedBy=multi-user.target
    SERVICE

    systemctl daemon-reload
    systemctl enable roomlink-status

    cat > /etc/caddy/Caddyfile <<CADDY
    ${local.fqdn} {
      redir / /estado 302
      reverse_proxy 127.0.0.1:3100
    }
    CADDY
    systemctl reload caddy || systemctl restart caddy
  EOF
  )

  tags = {
    project     = var.project
    environment = var.environment
    purpose     = "monitoreo-independiente"
  }
}
