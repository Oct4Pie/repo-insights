locals {
  services = toset(concat([
    "run.googleapis.com", "sqladmin.googleapis.com", "bigquery.googleapis.com",
    "secretmanager.googleapis.com", "cloudscheduler.googleapis.com",
  ], var.edge_domain == null ? [] : ["compute.googleapis.com"]))
  app_env = {
    APP_ORIGIN              = var.app_origin
    GITHUB_APP_ID           = var.github_app_id
    GITHUB_APP_SLUG         = var.github_app_slug
    GITHUB_CLIENT_ID        = var.github_client_id
    GITHUB_MODE             = "live"
    NEXT_TELEMETRY_DISABLED = "1"
  }
}

resource "google_project_service" "api" {
  for_each           = local.services
  service            = each.value
  disable_on_destroy = false
}

resource "google_sql_database_instance" "postgres" {
  name                = "repo-insights"
  database_version    = "POSTGRES_17"
  region              = var.region
  deletion_protection = true
  settings {
    tier              = "db-custom-1-3840"
    edition           = "ENTERPRISE"
    disk_autoresize   = true
    availability_type = "ZONAL"
    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
    }
    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }
  }
  depends_on = [google_project_service.api]
}

resource "google_sql_database" "insights" {
  name     = "insights"
  instance = google_sql_database_instance.postgres.name
}

resource "google_bigquery_dataset" "analytics" {
  for_each    = toset(["repo_insights_raw", "repo_insights"])
  dataset_id  = each.key
  location    = var.dataset_location
  description = "GH Archive normalization and ecosystem benchmark marts"
  depends_on  = [google_project_service.api]
}

resource "google_service_account" "runtime" {
  account_id   = "repo-insights-runtime"
  display_name = "Repo Insights Cloud Run runtime"
}

resource "google_service_account" "scheduler" {
  account_id   = "repo-insights-scheduler"
  display_name = "Repo Insights sync scheduler"
}

resource "google_project_iam_member" "sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_secret_manager_secret_iam_member" "runtime" {
  for_each   = var.secret_ids
  secret_id  = each.value
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${google_service_account.runtime.email}"
  depends_on = [google_project_service.api]
}

resource "google_cloud_run_v2_service" "web" {
  name                = "repo-insights"
  location            = var.region
  deletion_protection = true

  template {
    service_account                  = google_service_account.runtime.email
    timeout                          = "60s"
    max_instance_request_concurrency = 40
    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }
    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.postgres.connection_name]
      }
    }
    containers {
      image = var.web_image
      ports { container_port = 3000 }
      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }
      dynamic "env" {
        for_each = local.app_env
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "env" {
        for_each = var.secret_ids
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = env.value
              version = "latest"
            }
          }
        }
      }
    }
  }
  depends_on = [google_project_iam_member.sql_client, google_secret_manager_secret_iam_member.runtime]
}

resource "google_cloud_run_v2_service_iam_member" "public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.web.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}
