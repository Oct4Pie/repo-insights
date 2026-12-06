output "service_url" {
  value = google_cloud_run_v2_service.web.uri
}
output "sql_connection_name" {
  value = google_sql_database_instance.postgres.connection_name
}

output "edge_ip" {
  value = try(google_compute_global_address.edge["public"].address, null)
}
