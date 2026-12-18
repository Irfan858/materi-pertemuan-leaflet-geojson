# Materi Pertemuan: Pengenalan Leaflet.js & Memasukkan GeoJSON

Starter project terpisah (tanpa PHP/Laravel/Database) menggunakan **HTML5**, **CSS (Bootstrap 5 CDN)**, dan **JavaScript (Leaflet.js v1.9.4 CDN)** dengan studi kasus **Kota Bukittinggi, Sumatera Barat**.

## Tujuan Pembelajaran
1. Menginisialisasi peta interaktif dengan `L.map()` dan `L.tileLayer()` (OpenStreetMap & Esri Satellite).
2. Memahami perbedaan urutan koordinat:
   - **Leaflet (`setView`, `L.marker`, `L.circle`)**: `[latitude, longitude]` → `[-0.3055, 100.3692]`
   - **GeoJSON (`Polygon`, `Point`)**: `[longitude, latitude]` → `[100.3692, -0.3055]`
3. Menambahkan marker, circle, popup, tooltip, dan menangkap event klik pada peta.
4. Memuat file **GeoJSON eksternal** (`Polygon` Kecamatan/Kelurahan & `Point` Fasilitas Kesehatan) menggunakan `fetch()` dan `L.geoJSON()`.
5. Menerapkan `style`, `pointToLayer`, `filter`, dan `onEachFeature` pada layer GeoJSON serta membuat filter batas wilayah (Kecamatan / Kelurahan / Keduanya).

## Struktur Folder
```text
materi-pertemuan-leaflet-geojson/
├── latihan-1-dasar-leaflet.html   # Tahap 1: Peta dasar, marker Jam Gadang, circle, & klik koordinat
├── index.html                     # Tahap 2: Memasukkan GeoJSON (Kecamatan, Kelurahan, Faskes) + Bootstrap 5
├── css/
│   └── style.css                  # Styling peta & legenda
├── js/
│   └── app.js                     # Kode Leaflet + fetch() GeoJSON dengan komentar langkah demi langkah
└── data/
    ├── bukittinggi_kecamatan.geojson  # 3 poligon Kecamatan Kota Bukittinggi
    ├── bukittinggi_kelurahan.geojson  # 24 poligon Kelurahan Kota Bukittinggi
    └── faskes_bukittinggi.geojson     # 10 titik Faskes (RS, Puskesmas, Klinik)
```

## Cara Menjalankan
Karena `index.html` menggunakan `fetch('data/...')` untuk membaca file GeoJSON, jalankan folder ini menggunakan **local web server** (bukan membuka langsung via `file://` agar tidak terblokir kebijakan CORS browser):

1. **VS Code Live Server (Direkomendasikan untuk Mahasiswa):**
   - Buka folder `materi-pertemuan-leaflet-geojson` di VS Code.
   - Klik kanan pada `latihan-1-dasar-leaflet.html` atau `index.html` → pilih **Open with Live Server**.
2. **Atau lewat Terminal:**
   ```bash
   cd materi-pertemuan-leaflet-geojson
   python3 -m http.server 8080
   ```
   Lalu buka `http://localhost:8080/latihan-1-dasar-leaflet.html` atau `http://localhost:8080/index.html`.
