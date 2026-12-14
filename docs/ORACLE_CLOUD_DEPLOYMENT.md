# Deploying ShopEasy on Oracle Cloud Always Free (OCI)

This guide deploys the full 7-container ShopEasy stack onto a permanently free **Oracle Cloud Always Free** Ubuntu VM with a static public IP.

---

## 1. Create an Oracle Cloud Free Tier Account
1. Visit https://www.oracle.com/cloud/free/ and click **Start for free**.
2. Sign up with your email and complete identity verification (Oracle performs a temporary card authorization check that is immediately refunded; Always Free resources never charge).

---

## 2. Launch an Always Free Ubuntu VM
1. In the OCI Console, open the top-left menu -> **Compute** -> **Instances** -> **Create instance**.
2. Configure:
   - **Name:** `shopeasy-vm`
   - **Image:** Click **Change image** -> select **Canonical Ubuntu 24.04** (or 22.04).
   - **Shape:** Click **Change shape**:
     - **Recommended (Best Performance, Always Free):** **Ampere** -> `VM.Standard.A1.Flex` -> set **2 OCPUs, 12 GB RAM** (all ShopEasy Alpine images support ARM64 natively!).
     - **Fallback (if Ampere capacity is full in your region):** **Specialty and previous generation** -> `VM.Standard.E2.1.Micro` (Always Free, 1 GB RAM — our setup script automatically adds 2 GB swap).
   - **Networking:** Keep defaults and ensure **Assign a public IPv4 address** is selected.
   - **Add SSH keys:** Select **Generate a key pair for me** -> click **Save private key** (downloads `ssh-key-*.key`).
3. Click **Create** and wait ~1 minute until the state becomes **Running**. Note the **Public IP address**.

---

## 3. Open HTTP Port 80 in OCI Networking
1. On the Instance Details page, click your **Subnet** link (under *Primary VNIC*).
2. Click **Default Security List for vcn-...** -> **Add Ingress Rules**:
   - **Source CIDR:** `0.0.0.0/0`
   - **IP Protocol:** `TCP`
   - **Destination Port Range:** `80`
   - **Description:** `Allow ShopEasy HTTP traffic`
3. Click **Add Ingress Rules**.

---

## 4. SSH In & Deploy ShopEasy (One Command)

On your Mac terminal:
```bash
chmod 400 ~/Downloads/ssh-key-*.key
ssh -i ~/Downloads/ssh-key-*.key ubuntu@<OCI_PUBLIC_IP>
```

Once connected to the Ubuntu VM, run:
```bash
git clone https://github.com/umairshahid622/shopeasy.git
cd shopeasy
./scripts/oracle-vm-setup.sh
```

The script automatically:
- Creates a 2 GB swap file (for 1 GB Micro VMs)
- Opens TCP port `80` in OCI's built-in `iptables` firewall
- Installs Docker Engine & Docker Compose
- Generates secure random `.env` credentials on port `80`
- Builds versioned images (`v1`, `v2`, `v2-broken`) and launches all 7 containers

Open **`http://<OCI_PUBLIC_IP>`** in your browser!

---

## 5. Run Verification Demos on Oracle Cloud

```bash
./scripts/demo-load-balancing.sh http://localhost:80
./scripts/demo-failover.sh http://localhost:80
./scripts/demo-rollback.sh http://localhost:80
```
