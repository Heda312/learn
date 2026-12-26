#!/usr/bin/env bash
set -euo pipefail

# TODO 1: Add forward route on client so 10.42.20.0/24 routes via router (10.42.10.2)
# Example: docker compose exec -T client ip route replace ...

# TODO 2: Add symmetric return route on api so 10.42.10.0/24 routes via router (10.42.20.2)
# Example: docker compose exec -T api ip route replace ...

# TODO 3: Resolve 'api' via Docker embedded DNS 127.0.0.11 from router and print:
# echo "DNS_API_IP=${API_IP}"

# TODO 4: Inspect listening TCP sockets on api with 'ss -tln'

echo "TODO: implement setup-routing.sh"
exit 1
