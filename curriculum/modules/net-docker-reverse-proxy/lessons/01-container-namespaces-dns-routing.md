# Linux Network Namespaces, Bridge Subnets & Embedded Docker DNS

## 1. The Real-World Problem
An engineer containerized a working Node.js API and placed Nginx in front of it with `docker-compose.yml`. Locally on bare metal, `proxy_pass http://127.0.0.1:3000;` worked every time. Inside Docker Compose, every request immediately failed with `502 Bad Gateway` and `connect() failed (111: Connection refused)`. Changing `127.0.0.1` to the service name `api-backend` still returned `111: Connection refused` because the Node app was still calling `server.listen(3000, "127.0.0.1")`.

## 2. How It Works Under the Hood
Every Docker container runs inside its own isolated **Linux network namespace** (`netns`) with:
- Its own loopback interface `lo` (`127.0.0.1` — strictly private to that single container).
- Its own virtual Ethernet interface (`eth0`), connected via a kernel **`veth` pair** to a Linux bridge representing the Docker network subnet (for example `10.42.10.0/24`).
- Its own kernel **routing table** (`ip route`), which decides which gateway IP to use when destination IPs live on a different subnet.
- Inside user-defined Docker bridge networks, Docker injects `nameserver 127.0.0.11` into `/etc/resolv.conf`. That embedded DNS daemon maps Compose service names (`api-backend`) to their live container bridge IPs dynamically.

```mermaid
flowchart LR
    subgraph NS_Client["Container: client (10.42.10.10)"]
        C_LO["lo 127.0.0.1 (isolated)"]
        C_ETH["eth0 10.42.10.10"]
    end
    subgraph NS_Router["Container: router (ip_forward=1)"]
        R_A["eth0 10.42.10.2"]
        R_B["eth1 10.42.20.2"]
    end
    subgraph NS_API["Container: api (10.42.20.10)"]
        A_ETH["eth0 10.42.20.10"]
        A_SOCK["0.0.0.0:8080 (NOT 127.0.0.1)"]
    end
    C_ETH -->|"subnet_a via 10.42.10.2"| R_A
    R_A -->|"kernel forwarding"| R_B
    R_B -->|"subnet_b"| A_ETH
    A_ETH --> A_SOCK
```

```step-through
{
  "title": "Tracing a Cross-Container HTTP Request Across Docker DNS & Bridge Routing",
  "steps": [
    {
      "label": "1. Service Name Resolution",
      "state": "proxy calls getaddrinfo('api-backend') -> UDP query to 127.0.0.11:53",
      "note": "User-defined Docker bridge networks provide embedded DNS at 127.0.0.11 (the legacy default 'bridge' network does NOT resolve service names)."
    },
    {
      "label": "2. Route Table Lookup",
      "state": "ip route match: 172.24.0.0/16 dev eth0 src 172.24.0.2 (or static route via router IP)",
      "note": "If the target IP is on a different subnet, the kernel checks for a static route ('via <router-ip>'); otherwise packets hit the default gateway and fail."
    },
    {
      "label": "3. veth Pair & Socket Bind Check",
      "state": "Packet enters api-backend eth0 (172.24.0.3:3000)",
      "note": "If api-backend bound 127.0.0.1:3000, the kernel drops the SYN with TCP RST (111 Connection Refused). Binding 0.0.0.0:3000 accepts bridge traffic."
    },
    {
      "label": "4. Return Path Symmetry",
      "state": "api-backend replies to 10.42.10.10 via return route 10.42.10.0/24 via 10.42.20.2",
      "note": "Multi-subnet routing fails silently if you only add the forward route on the client without adding the return route on the destination."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **User-defined bridge networks** give automatic DNS service discovery and network-level isolation without modifying host routing tables.
- **Avoid `network_mode: host`** in application stacks: it destroys port isolation, leaks container services onto host interfaces, breaks Compose service DNS (`127.0.0.11`), and creates port collisions across environments.
- **Manual static routing (`ip route`)** is essential for understanding L3 packet forwarding, VPNs, and Kubernetes CNI overlays, whereas standard service-to-service Docker Compose apps should attach communicating containers to a shared user-defined bridge rather than managing static routes manually.

## 4. Production Anti-Patterns
1. **Binding containerized servers to `127.0.0.1` instead of `0.0.0.0`:**
   ```js
   // Bad: reachable only inside the container's own loopback namespace
   server.listen(3000, "127.0.0.1");

   // Good: accepts connections arriving on the container's Docker bridge interface
   server.listen(3000, "0.0.0.0");
   ```
2. **Publishing internal database or API ports directly on the host:**
   ```yaml
   # Bad: exposes private backend directly on 0.0.0.0:3000, bypassing the reverse proxy
   services:
     api-backend:
       ports:
         - "3000:3000"

   # Good: keep backend unexposed on the host; attach only to internal_net
   services:
     api-backend:
       expose:
         - "3000"
       networks:
         - internal_net
   ```
3. **Debugging blindly instead of using `dig`, `ip route`, and `ss -tln`:**
   Always confirm (1) DNS resolves to an IP (`dig @127.0.0.11 <service>`), (2) the route exists (`ip route get <ip>`), and (3) the target socket listens on `0.0.0.0:<port>` (`ss -tln`).

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why '127.0.0.1' inside a proxy container never reaches a sibling backend container on the same Docker Compose bridge network, and how Docker's embedded DNS at 127.0.0.11 resolves service names.
