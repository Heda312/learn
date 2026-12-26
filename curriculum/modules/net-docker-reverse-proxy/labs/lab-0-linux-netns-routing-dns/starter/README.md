# Lab 0 (Under the Hood): Manual Linux Subnet Routing, Packet Forwarding & DNS Diagnostics

Before introducing Nginx or reverse proxies, build cross-subnet container reachability by hand using Linux routing tables (`ip route`), packet forwarding, Docker embedded DNS (`127.0.0.11`), and socket inspection (`ss`).

## Topology (`docker-compose.yml`)
- `client` (`nicolaka/netshoot`): attached ONLY to `subnet_a` (`10.42.10.0/24`, IP `10.42.10.10`).
- `router` (`nicolaka/netshoot`): attached to BOTH `subnet_a` (`10.42.10.2`) and `subnet_b` (`10.42.20.2`), with `net.ipv4.ip_forward=1`.
- `api` (`nicolaka/netshoot`): attached ONLY to `subnet_b` (`10.42.20.0/24`, IP `10.42.20.10`), running a minimal HTTP responder on `0.0.0.0:8080`.

## Requirements (`setup-routing.sh`)
Complete `setup-routing.sh` so that when executed against the running Compose stack:
1. Adds the forward route inside `client`: `ip route replace 10.42.20.0/24 via 10.42.10.2`.
2. Adds the symmetric return route inside `api`: `ip route replace 10.42.10.0/24 via 10.42.20.2`.
3. Queries Docker's embedded DNS (`127.0.0.11`) from `router` to resolve `api` and prints `DNS_API_IP=<ip>`.
4. Runs `ss -tln` inside `api` and prints the listening socket line for port `8080`.
