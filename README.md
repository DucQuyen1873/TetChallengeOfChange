# 🏮 Tập Đến Tết Đinh Mùi 2027 (PWA Offline)

Ứng dụng web PWA cá nhân, mobile-first, tiếng Việt hoàn toàn giúp theo dõi hành trình tập luyện đếm ngược đến **Mùng 1 Tết Đinh Mùi (06/02/2027)**.

- **HTML, CSS, JavaScript thuần** — không backend, không đăng nhập, không phụ thuộc thư viện ngoài.
- **Lưu trữ 100% trên máy bằng IndexedDB** (kèm ảnh nén, video ngắn và tự động gọi `navigator.storage.persist()`).
- **Chạy offline hoàn toàn** nhờ Service Worker & Web App Manifest, cài thẳng lên màn hình chính iPhone / Android.
- **Múi giờ chuẩn `Asia/Ho_Chi_Minh`** (UTC+7), hỗ trợ giao diện **Sáng / Tối**.
- **Tách riêng file dữ liệu bài tập** tại `data/exercises.js` để dễ chỉnh sửa.

---

## Cấu trúc thư mục

```text
├── index.html              # Giao diện chính của ứng dụng
├── manifest.webmanifest    # Cấu hình PWA cài lên màn hình chính
├── sw.js                   # Service Worker lưu cache chạy offline
├── css/
│   └── styles.css          # Giao diện mobile-first, Sáng / Tối
├── data/
│   └── exercises.js        # Dữ liệu lịch tập T2–CN, giai đoạn, kỹ thuật (dễ sửa)
├── js/
│   ├── app.js              # Logic giao diện & tương tác chính
│   ├── date-phase.js       # Múi giờ VN, đếm ngược Tết, tính tuần & giai đoạn
│   ├── db.js               # IndexedDB + navigator.storage.persist() + dung lượng
│   ├── media.js            # Nén ảnh Canvas, kiểm tra video < 15s, tạo thumbnail
│   ├── zip.js              # Tạo & giải nén file ZIP thuần JS (kèm ảnh/video)
│   ├── ics.js              # Xuất file nhắc lịch hằng ngày (.ics)
│   ├── charts.js           # Biểu đồ SVG (cân nặng TB tuần, reps, số đo)
│   └── timer.js            # Đếm giờ nghỉ tự động & khởi động 5 phút
└── icons/                  # Biểu tượng ứng dụng PNG & SVG
```

---

## 1. Cách chạy thử trên máy tính

> Lưu ý: Vì ứng dụng dùng ES Modules và Service Worker, bạn cần mở qua một máy chủ cục bộ (`http://localhost`) thay vì nhấp đúp trực tiếp file `index.html`.

### Cách A: Dùng Python (khuyên dùng — có sẵn trên nhiều máy)
Mở Terminal / PowerShell tại thư mục dự án và chạy:

```bash
python -m http.server 8080
```

Sau đó mở trình duyệt tại: `http://localhost:8080`

### Cách B: Dùng Node.js
```bash
npx serve . -l 8080
```

### Cách C: Dùng VS Code
Cài tiện ích **Live Server**, nhấp chuột phải vào `index.html` → **Open with Live Server**.

### Mẹo xem trước các mốc ngày khác nhau
Bạn có thể thêm tham số `?date=YYYY-MM-DD` vào URL để kiểm thử các giai đoạn:
- Giai đoạn 1 (đến 03/01 — bài 3 set → 2 set): `http://localhost:8080/?date=2026-12-25`
- Giai đoạn 2 (04/01–17/01 — đủ set, tăng reps): `http://localhost:8080/?date=2027-01-04`
- Giai đoạn 3 (18/01–31/01 — tăng tải dây/balo): `http://localhost:8080/?date=2027-01-18`
- Giai đoạn 4 (01/02–05/02 — giảm 1 set đón Tết): `http://localhost:8080/?date=2027-02-01`
- Mùng 1 Tết (từ 06/02 — lời chúc & tổng kết): `http://localhost:8080/?date=2027-02-06`

---

## 2. Cách đưa lên GitHub Pages và cài vào điện thoại

### Bước 1: Đẩy mã nguồn lên GitHub
1. Tạo một repository mới trên GitHub (ví dụ: `tap-tet-2027`, đặt chế độ **Public** hoặc Private nếu dùng GitHub Pro).
2. Trong thư mục dự án trên máy tính, chạy:

```bash
git init
git add .
git commit -m "Khoi tao PWA Tap Den Tet Dinh Mui 2027"
git branch -M main
git remote add origin https://github.com/<ten-tai-khoan>/tap-tet-2027.git
git push -u origin main
```

### Bước 2: Bật GitHub Pages
1. Vào repository trên GitHub → chọn tab **Settings** → mục **Pages** (cột bên trái).
2. Ở phần **Build and deployment**:
   - **Source**: chọn `Deploy from a branch`.
   - **Branch**: chọn `main` và thư mục `/ (root)` → bấm **Save**.
3. Đợi 1–2 phút, GitHub sẽ cấp đường dẫn dạng:
   `https://<ten-tai-khoan>.github.io/tap-tet-2027/`

*(Tất cả đường dẫn trong app, manifest và service worker đều dùng đường dẫn tương đối `./` nên chạy hoàn hảo trên GitHub Pages.)*

### Bước 3: Cài lên màn hình chính điện thoại
- **Trên iPhone (iOS Safari)**:
  1. Mở đường dẫn GitHub Pages bằng trình duyệt **Safari**.
  2. Bấm nút **Chia sẻ (Share)** ở thanh dưới cùng (biểu tượng ô vuông mũi tên lên).
  3. Chọn **Thêm vào Màn hình chính (Add to Home Screen)** → bấm **Thêm**.
- **Trên Android (Google Chrome)**:
  1. Mở đường dẫn GitHub Pages bằng **Chrome**.
  2. Bấm vào biểu ngữ **Cài đặt ứng dụng** (hoặc nút trong tab **Cài đặt** của app), hoặc bấm menu `⋮` → **Thêm vào màn hình chính / Cài đặt ứng dụng**.

Sau khi cài xong, mở app từ biểu tượng ngoài màn hình chính: ứng dụng chạy toàn màn hình, hoạt động offline kể cả khi tắt mạng, và giữ dữ liệu cục bộ bằng IndexedDB.

---

## 3. Tùy chỉnh bài tập

Mở file `data/exercises.js` để sửa tên bài, số set, khoảng reps, thời gian nghỉ (`restSec`), hoặc hướng dẫn kỹ thuật (`technique`). Nếu chỉnh sửa sau khi đã triển khai lên GitHub Pages, hãy tăng số phiên bản `CACHE_NAME` trong `sw.js` (ví dụ `tet-gym-2027-v2`) để điện thoại tự cập nhật bản mới.
