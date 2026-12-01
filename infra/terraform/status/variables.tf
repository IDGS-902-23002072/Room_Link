variable "subscription_id" {
  description = "Azure Subscription ID (Azure for Students)"
  type        = string
  default     = "e2641be1-af9a-4d98-a264-208a2adbec72"
}

variable "location" {
  description = "Misma región que producción: canadacentral es la que tiene cuota Bpsv2 (ARM) en esta suscripción."
  type        = string
  default     = "canadacentral"
}

variable "vm_size" {
  description = <<-DESC
    B2pts_v2 = ARM Ampere, 2 vCPU / 1 GiB. Alcanza porque en esta VM solo corren
    Node, MySQL y las suites Vitest en memoria: no hay Chromium ni builds de Expo.
    Ojo con el costo: las 750 h/mes gratis de Azure for Students ya las consume la
    VM de producción, así que esta segunda VM sí se cobra (~6.72 USD/mes de
    cómputo + 2.64 de disco + 3.65 de IP ≈ 13 USD/mes).
  DESC
  type        = string
  default     = "Standard_B2pts_v2"
}

variable "vm_image_sku" {
  description = "SKU de la imagen Ubuntu 24.04. 'server-arm64' para VMs ARM (Bpsv2)."
  type        = string
  default     = "server-arm64"
}

variable "project" {
  description = "Prefijo del proyecto"
  type        = string
  default     = "roomlink"
}

variable "environment" {
  description = "Entorno de este despliegue. Separado de 'prod' a propósito: la página de estado no debe caer con la aplicación."
  type        = string
  default     = "status"
}

variable "admin_username" {
  description = "Usuario SSH de la VM Ubuntu"
  type        = string
  default     = "azureuser"
}

variable "admin_ssh_public_key" {
  description = "Clave pública SSH autorizada en la VM de estado. Se pasa por -var o TF_VAR_admin_ssh_public_key; no se guarda en el repositorio."
  type        = string
}

variable "ssh_source_address" {
  description = "Origen permitido para SSH (CIDR o IP). '*' deja el puerto 22 abierto a Internet; conviene fijarlo a la IP del origen de despliegue."
  type        = string
  default     = "*"
}

variable "prod_public_ip" {
  description = <<-DESC
    IP pública de vm-roomlink-prod. Es el único origen al que se le abre MySQL
    (3306) en esta VM, porque producción escribe aquí su bitácora de peticiones.
    Se obtiene con:
      az network public-ip show -g rg-roomlink-prod -n pip-roomlink-prod --query ipAddress -o tsv
    Si se recrea la VM de producción, esta IP cambia y hay que actualizarla.
  DESC
  type        = string
}

variable "mysql_monitor_password" {
  description = "Contraseña del usuario roomlink_monitor. Se pasa por TF_VAR_mysql_monitor_password; nunca se commitea."
  type        = string
  sensitive   = true
}

variable "mysql_root_password" {
  description = "Contraseña de root de MySQL en la VM de estado."
  type        = string
  sensitive   = true
}

variable "monitor_ingest_token" {
  description = "Token de servicio para la ingesta (sondeos, respaldos y corridas). El mismo que usa producción."
  type        = string
  sensitive   = true
}

variable "monitor_admin_token" {
  description = "Token con el que se abre el panel de monitoreo. Distinto del de ingesta."
  type        = string
  sensitive   = true
}

variable "roomlink_base_url" {
  description = "Origen HTTPS de producción que el programador sondea con GET /ready."
  type        = string
  default     = "https://roomlink-prod-xdg80v.canadacentral.cloudapp.azure.com"
}
