# Góc Ôn Bài: website quán trà sữa, cà phê học bài

Chỉ cần Node.js 18 trở lên. Không phải cài thêm thư viện.

## Chạy trên máy

1. Giải nén, mở terminal trong thư mục `goc-on-bai`.
2. Chạy `node server.js`.
3. Mở http://localhost:3000 để xem website.
4. Mở http://localhost:3000/login, nhập **mã cài đặt** in trong terminal rồi đặt tên đăng nhập và mật khẩu.

Đổi cổng: PowerShell `$env:PORT=8080; node server.js`, macOS/Linux `PORT=8080 node server.js`.

## Địa chỉ các trang

| Trang | Địa chỉ |
|---|---|
| Trang chủ | `/` |
| Liên hệ | `/lien-he` |
| Thông tin doanh nghiệp | `/thong-tin` |
| Đăng nhập | `/login` |
| Quản trị | `/quan-tri` |
| Trang xây dựng | `/xay-dung` |

Website không có link nào dẫn tới `/login`. Chỉnh sửa được lưu nháp, bấm **Xuất bản** thì khách mới thấy.

## Mã nguồn

- `server.js`: máy chủ, đăng nhập, lưu đơn hàng, tải ảnh
- `public/app.js`: giao diện website, trang xây dựng, quản trị
- `public/style.css`: màu sắc, bố cục
- `content.mau.json`: nội dung mẫu, chỉ dùng ở lần chạy đầu
- `data/`: tự tạo khi chạy, chứa nội dung, đơn hàng, tài khoản, ảnh. Sao lưu thư mục này, không đưa lên GitHub.

## Quên mật khẩu

Dừng máy chủ, chạy `node server.js --reset-admin`, rồi chạy lại `node server.js` và tạo tài khoản mới.

## Đưa lên mạng

Cần hosting chạy được Node.js và có ổ đĩa lưu lâu dài (VPS, hoặc dịch vụ có gắn ổ đĩa). Hosting chỉ chạy PHP hoặc web tĩnh thì không dùng được. Các biến môi trường:

- `PORT`: cổng chạy
- `HTTPS=1`: đặt khi website chạy qua https
- `TRUST_PROXY=1`: chỉ đặt khi đứng sau Nginx hoặc proxy của nhà cung cấp
- `DATA_DIR`: thư mục lưu dữ liệu, trỏ tới ổ đĩa lâu dài
