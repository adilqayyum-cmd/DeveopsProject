output "instance_id" {
  description = "EC2 instance id"
  value       = aws_instance.server.id
}

output "public_ip" {
  description = "Public IPv4 address"
  value       = aws_instance.server.public_ip
}

output "public_dns" {
  description = "Public DNS name"
  value       = aws_instance.server.public_dns
}

output "private_key_path" {
  description = "Local path of the generated SSH private key"
  value       = local_file.private_key.filename
}

output "ssh_command" {
  description = "SSH command to log in"
  value       = "ssh -i .tools/${local.name_prefix}-aws-key.pem ubuntu@${aws_instance.server.public_ip}"
}
