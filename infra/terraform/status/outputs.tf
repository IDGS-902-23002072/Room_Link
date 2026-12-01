output "status_url" {
  description = "Página pública de estado."
  value       = "https://${local.fqdn}/estado"
}

output "panel_url" {
  description = "Panel de monitoreo; se abre con MONITOR_ADMIN_TOKEN."
  value       = "https://${local.fqdn}/estado/panel"
}

output "fqdn" {
  description = "Nombre DNS de la VM de estado."
  value       = local.fqdn
}

output "public_ip" {
  description = "IP pública de la VM de estado."
  value       = azurerm_public_ip.vm.ip_address
}

output "monitor_db_host_para_produccion" {
  description = <<-DESC
    Valor de MONITOR_DB_HOST que hay que poner en /opt/roomlink/.env de la VM de
    producción para que su bitácora se escriba aquí. Acompañarlo de
    MONITOR_DB_PORT=3306 y MONITOR_DB_SSL=true.
  DESC
  value       = local.fqdn
}

output "ssh" {
  description = "Acceso administrativo a la VM de estado."
  value       = "ssh ${var.admin_username}@${local.fqdn}"
}
