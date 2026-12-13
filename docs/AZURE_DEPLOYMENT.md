# Deploying ShopEasy on a Microsoft Azure Virtual Machine

This guide walks through deploying the full ShopEasy Docker Compose stack onto an Azure Ubuntu VM so your site is accessible over a public IP address.

---

## 1. Create the Azure Virtual Machine

1. Sign in to the [Azure Portal](https://portal.azure.com).
2. Click **Create a resource** -> **Virtual Machine**.
3. Configure the basics:
   - **Resource group:** `shopeasy-rg` (Create new)
   - **Virtual machine name:** `shopeasy-vm`
   - **Image:** `Ubuntu Server 24.04 LTS - x64 Gen2`
   - **Size:** `Standard_B2s` (2 vCPUs, 4 GB RAM — fits comfortably in Azure for Students credits)
   - **Authentication type:** SSH public key (download the `.pem` key file)
   - **Public inbound ports:** Allow selected ports -> select **SSH (22)** and **HTTP (80)**.
4. Click **Review + create** -> **Create**, then note the VM's **Public IP address** once deployment completes.

---

## 2. Connect to the VM via SSH

```bash
chmod 400 ~/Downloads/shopeasy-vm_key.pem
ssh -i ~/Downloads/shopeasy-vm_key.pem azureuser@<AZURE_VM_PUBLIC_IP>
```

---

## 3. Install Docker Engine & Docker Compose Plugin

Run these commands inside the Azure VM:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git

sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Allow running docker without sudo
sudo usermod -aG docker "$USER"
newgrp docker

# Verify installation
docker --version
docker compose version
```

---

## 4. Clone the Repository & Configure Production `.env`

```bash
git clone https://github.com/umairshahid622/shopeasy.git
cd shopeasy

cp .env.example .env
```

Edit `.env` to expose ShopEasy on standard HTTP port `80` and set strong secrets:

```bash
nano .env
```

Update these lines:
```dotenv
HTTP_PORT=80
POSTGRES_PASSWORD=<choose-a-strong-password>
JWT_SECRET=<choose-a-long-random-secret>
CATALOGUE_VERSION=v1
```

---

## 5. Build Versioned Images & Launch the Stack

```bash
chmod +x scripts/*.sh
./scripts/build-versions.sh
docker compose up -d
docker compose ps
```

Wait ~15 seconds until all containers report `healthy`, then open:

```text
http://<AZURE_VM_PUBLIC_IP>
```

---

## 6. Run Verification Demos on Azure

```bash
# 1. Verify round-robin load balancing across 3 replicas
./scripts/demo-load-balancing.sh http://localhost:80

# 2. Simulate container crash & verify zero-downtime auto-recovery
./scripts/demo-failover.sh http://localhost:80

# 3. Demonstrate bad v2 rollout & instant rollback to v1
./scripts/demo-rollback.sh http://localhost:80
```

> **Cost-Saving Tip:** Stop (deallocate) your Azure VM from the Azure Portal whenever you are not recording your demo or presenting to avoid burning Azure credits. Your Docker images and `shopeasy_pgdata` volume remain safely stored on the VM disk.
