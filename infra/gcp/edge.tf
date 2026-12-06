locals {
  edge = var.edge_domain == null ? {} : { public = var.edge_domain }
}

resource "google_compute_global_address" "edge" {
  for_each   = local.edge
  name       = "repo-insights-edge"
  depends_on = [google_project_service.api]
}

resource "google_compute_region_network_endpoint_group" "web" {
  for_each              = local.edge
  name                  = "repo-insights-web"
  region                = var.region
  network_endpoint_type = "SERVERLESS"
  cloud_run {
    service = google_cloud_run_v2_service.web.name
  }
}

resource "google_compute_backend_service" "web" {
  for_each              = local.edge
  name                  = "repo-insights-web"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  protocol              = "HTTP"
  enable_cdn            = true

  backend {
    group = google_compute_region_network_endpoint_group.web[each.key].id
  }
  cdn_policy {
    cache_mode        = "USE_ORIGIN_HEADERS"
    negative_caching  = false
    serve_while_stale = 0
    cache_key_policy {
      include_host         = true
      include_protocol     = true
      include_query_string = true
    }
  }
}

resource "google_compute_url_map" "edge" {
  for_each        = local.edge
  name            = "repo-insights-https"
  default_service = google_compute_backend_service.web[each.key].id
}

resource "google_compute_managed_ssl_certificate" "edge" {
  for_each = local.edge
  name     = "repo-insights-web"
  managed {
    domains = [each.value]
  }
  depends_on = [google_project_service.api]
}

resource "google_compute_target_https_proxy" "edge" {
  for_each         = local.edge
  name             = "repo-insights-web"
  url_map          = google_compute_url_map.edge[each.key].id
  ssl_certificates = [google_compute_managed_ssl_certificate.edge[each.key].id]
}

resource "google_compute_global_forwarding_rule" "edge" {
  for_each              = local.edge
  name                  = "repo-insights-https"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  ip_address            = google_compute_global_address.edge[each.key].address
  port_range            = "443"
  target                = google_compute_target_https_proxy.edge[each.key].id
}
