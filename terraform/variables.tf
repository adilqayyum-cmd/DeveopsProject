variable "aws_region" {
  description = "AWS region for all resources"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Prefix for resource names and tags"
  type        = string
  default     = "stockflow"
}

variable "instance_type" {
  description = "EC2 instance type (m7i-flex.large is free-tier eligible in ap-south-1: 2 vCPU, 8 GB RAM)"
  type        = string
  default     = "m7i-flex.large"
}

variable "ssh_allowed_cidr" {
  description = "CIDR allowed to reach SSH (port 22)"
  type        = string
  default     = "182.190.46.2/32"
}

variable "root_volume_size_gb" {
  description = "Root EBS volume size in GB"
  type        = number
  default     = 30
}
