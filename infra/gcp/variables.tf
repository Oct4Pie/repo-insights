variable "project_id" {
  type        = string
  description = "Existing GCP project."
}
variable "region" {
  type        = string
  default     = "us-central1"
  description = "Cloud Run and Cloud SQL region."
}
variable "dataset_location" {
  type        = string
  default     = "US"
  description = "BigQuery dataset location."
}
variable "app_origin" {
  type        = string
  description = "Public HTTPS origin for OAuth redirects and session cookies."
  validation {
    condition     = can(regex("^https://[^/]+$", var.app_origin))
    error_message = "Set an HTTPS origin without a trailing slash."
  }
}
variable "web_image" {
  type        = string
  description = "Published web image URI pinned to a digest."
}
variable "jobs_image" {
  type        = string
  description = "Published jobs image URI pinned to a digest."
}
variable "github_app_id" {
  type = string
}
variable "github_app_slug" {
  type = string
}
variable "github_client_id" {
  type = string
}
variable "secret_ids" {
  type        = map(string)
  description = "Existing Secret Manager secret names keyed by environment variable. Populate the versions outside Terraform."
  validation {
    condition = alltrue([for key in [
      "DATABASE_URL", "GITHUB_CLIENT_SECRET", "GITHUB_PRIVATE_KEY", "GITHUB_WEBHOOK_SECRET"
    ] : contains(keys(var.secret_ids), key)])
    error_message = "Provide database and GitHub App secret references."
  }
}

variable "edge_domain" {
  type        = string
  default     = null
  description = "Optional DNS name for the global HTTPS load balancer and badge CDN."
}
