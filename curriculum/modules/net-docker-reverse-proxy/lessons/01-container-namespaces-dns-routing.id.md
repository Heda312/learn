# Linux Network Namespace, Bridge Subnet & Embedded Docker DNS

## 1. Masalah di Dunia Nyata
Seorang engineer mengemas API Node.js yang sudah berjalan baik ke dalam kontainer lalu menempatkan Nginx di depannya dengan `docker-compose.yml`. Secara lokal di bare metal, `proxy_pass http://127.0.0.1:3000;` selalu berhasil. Begitu dijalankan di Docker Compose, setiap request langsung gagal dengan `502 Bad Gateway` dan `connect() failed (111: Connection refused)`. Setelah mengganti `127.0.0.1` menjadi nama service `api-backend`, hasilnya tetap `111: Connection refused` karena aplikasi Node masih memanggil `server.listen(3000, "127.0.0.1")`.

## 2. Cara Kerja di Balik Layar
Setiap kontainer Docker berjalan di dalam **Linux network namespace** (`netns`) terisolasi miliknya sendiri dengan:
- Interface loopback `lo` miliknya sendiri (`127.0.0.1` — sepenuhnya privat untuk satu kontainer itu saja).
- Interface Ethernet virtual (`eth0`) miliknya sendiri, yang terhubung melalui **`veth` pair** kernel ke sebuah Linux bridge yang merepresentasikan bridge subnet Docker (misalnya `10.42.10.0/24`).
- **Routing table** kernel (`ip route`) miliknya sendiri, yang menentukan IP gateway mana yang dipakai ketika IP tujuan berada di subnet berbeda.
- Di dalam user-defined bridge network Docker, Docker menyuntikkan `nameserver 127.0.0.11` ke `/etc/resolv.conf`. Daemon embedded DNS tersebut memetakan nama service Compose (`api-backend`) ke IP bridge kontainer yang aktif secara dinamis.

```mermaid
flowchart LR
    subgraph NS_Client["Kontainer: client (10.42.10.10)"]
        C_LO["lo 127.0.0.1 (terisolasi)"]
        C_ETH["eth0 10.42.10.10"]
    end
    subgraph NS_Router["Kontainer: router (ip_forward=1)"]
        R_A["eth0 10.42.10.2"]
        R_B["eth1 10.42.20.2"]
    end
    subgraph NS_API["Kontainer: api (10.42.20.10)"]
        A_ETH["eth0 10.42.20.10"]
        A_SOCK["0.0.0.0:8080 (BUKAN 127.0.0.1)"]
    end
    C_ETH -->|"subnet_a via 10.42.10.2"| R_A
    R_A -->|"kernel forwarding"| R_B
    R_B -->|"subnet_b"| A_ETH
    A_ETH --> A_SOCK
```

```step-through
{
  "title": "Menelusuri Request HTTP Lintas Kontainer Melalui Docker DNS & Bridge Routing",
  "steps": [
    {
      "label": "1. Resolusi Nama Service",
      "state": "proxy memanggil getaddrinfo('api-backend') -> query UDP ke 127.0.0.11:53",
      "note": "User-defined bridge network Docker menyediakan embedded DNS di 127.0.0.11 (jaringan default 'bridge' lama TIDAK meresolve nama service)."
    },
    {
      "label": "2. Pencarian Route Table",
      "state": "ip route match: 172.24.0.0/16 dev eth0 src 172.24.0.2 (atau static route via IP router)",
      "note": "Jika IP tujuan berada di subnet lain, kernel memeriksa apakah ada static route ('via <router-ip>'); jika tidak ada, paket dikirim ke default gateway dan gagal."
    },
    {
      "label": "3. veth Pair & Pengecekan Socket Bind",
      "state": "Paket masuk ke eth0 api-backend (172.24.0.3:3000)",
      "note": "Jika api-backend hanya bind ke 127.0.0.1:3000, kernel membalas SYN dengan TCP RST (111 Connection Refused). Binding ke 0.0.0.0:3000 menerima trafik dari bridge."
    },
    {
      "label": "4. Simetri Jalur Balik (Return Path)",
      "state": "api-backend membalas ke 10.42.10.10 lewat return route 10.42.10.0/24 via 10.42.20.2",
      "note": "Routing multi-subnet gagal secara diam-diam jika kamu hanya menambahkan forward route di client tanpa menambahkan return route di tujuan."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **User-defined bridge network** memberikan service discovery DNS otomatis dan isolasi tingkat jaringan tanpa memodifikasi routing table host.
- **Hindari `network_mode: host`** pada stack aplikasi: mode ini menghancurkan isolasi port, membocorkan service kontainer ke interface host, memutus DNS service Compose (`127.0.0.11`), dan memicu bentrok port lintas lingkungan.
- **Static routing manual (`ip route`)** sangat penting untuk memahami packet forwarding L3, VPN, dan overlay CNI Kubernetes, sedangkan aplikasi Docker Compose antar-service yang standar sebaiknya menempelkan kontainer yang saling berkomunikasi ke satu user-defined bridge yang sama alih-alih mengelola static route secara manual.

## 4. Anti-Pattern di Produksi
1. **Melakukan bind server dalam kontainer ke `127.0.0.1` alih-alih `0.0.0.0`:**
   ```js
   // Buruk: hanya bisa dijangkau dari loopback namespace milik kontainer itu sendiri
   server.listen(3000, "127.0.0.1");

   // Baik: menerima koneksi yang masuk lewat interface bridge Docker kontainer
   server.listen(3000, "0.0.0.0");
   ```
2. **Memublikasikan port database atau API internal langsung ke host:**
   ```yaml
   # Buruk: mengekspos backend privat langsung di 0.0.0.0:3000, mem-bypass reverse proxy
   services:
     api-backend:
       ports:
         - "3000:3000"

   # Baik: jaga backend tidak terekspos di host; tempelkan hanya ke internal_net
   services:
     api-backend:
       expose:
         - "3000"
       networks:
         - internal_net
   ```
3. **Debugging secara membabi buta alih-alih memakai `dig`, `ip route`, dan `ss -tln`:**
   Selalu pastikan (1) DNS teresolve ke sebuah IP (`dig @127.0.0.11 <service>`), (2) rute tersedia (`ip route get <ip>`), dan (3) socket tujuan mendengarkan pada `0.0.0.0:<port>` (`ss -tln`).

## 5. Pertanyaan Gerbang Feynman
Jelaskan dalam 2–3 kalimat mengapa '127.0.0.1' di dalam kontainer proxy tidak pernah bisa menjangkau kontainer backend sebelah pada bridge network Docker Compose yang sama, dan bagaimana embedded DNS Docker di 127.0.0.11 meresolve nama service.
