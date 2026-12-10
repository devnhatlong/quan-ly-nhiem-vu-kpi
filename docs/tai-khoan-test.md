# Tài khoản thử nghiệm

Tạo bằng `node server/scripts/seed-test-data.js`. Mật khẩu ban đầu: `123456`. Lần đăng nhập đầu, hệ thống bắt đổi mật khẩu (khách chốt 2026-12-10).

Quên mật khẩu đã đổi thì đặt lại về `123456` bằng `node server/scripts/seed-test-data.js --reset-password`. Lệnh này đăng xuất mọi phiên của các tài khoản test.

| Tên đăng nhập | Họ tên | Cấp bậc | Vai trò |
|---|---|---|---|
| `truongban` | Nguyễn Văn Hùng | Thượng tá | Trưởng ban + Quản trị hệ thống |
| `phoban1` | Trần Quốc Tuấn | Trung tá | Phó ban |
| `phoban2` | Lê Thị Hạnh | Trung tá | Phó ban |
| `troly1` | Phạm Minh Đức | Thiếu tá | Trợ lý |
| `troly2` | Hoàng Thu Trang | Đại úy | Trợ lý |
| `troly3` | Vũ Đức Nam | Thượng úy | Trợ lý |
| `superadmin@gmail.com` | - | - | Quản trị hệ thống (tài khoản cũ, giữ lại, không khoá) |

Tài khoản `superadmin@gmail.com` không do script tạo, nên script không đổi được mật khẩu của nó.

## Dữ liệu demo

`node server/scripts/seed-demo-data.js` đổ dữ liệu để xem giao diện:
- 25 nhiệm vụ đủ trạng thái: hoàn thành, đang làm có phần việc, chưa thực hiện, chờ phối hợp, quá hạn, chờ xác nhận, đề nghị gia hạn, tự khai chờ duyệt;
- kế hoạch năm → quý → tháng → tuần, có kế thừa, chuyển tiếp, gắn nhiệm vụ;
- 14 hồ sơ chuyên ngành cho cả 8 phân hệ.

Ngày tính theo hôm chạy. `--clean` gỡ đúng phần demo (không đụng dữ liệu tự nhập), `--reset` gỡ rồi đổ lại.

Kiểm tra theo vai trò:
- `truongban`: giao việc, duyệt bước cuối, ban hành kế hoạch, chỉnh ngưỡng cảnh báo, quản trị.
- `phoban1`, `phoban2`: giao việc cho trợ lý mình phụ trách, duyệt bước 1, lập kế hoạch.
- `troly1`–`troly3`: xử lý nhiệm vụ, tự khai, xem kế hoạch.
