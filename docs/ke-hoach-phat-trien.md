# Kế hoạch phát triển

Nguồn yêu cầu (cập nhật 2026-12-10):
- `docs/requirement/Sáng kiến KPI.docx` - bản gốc: quản lý nhiệm vụ của một Ban, web app trên LAN, 5–20 người.
- `docs/requirement/Tong_hop_yeu_cau_va_demo_Tro_ly_AI_TMKH.docx` - **đề cương bổ sung** (mới nhất): 15 phân hệ nghiệp vụ, ngân sách, mua sắm, kế hoạch kế thừa, trợ lý AI cục bộ. Bổ sung cho bản gốc, không thay thế.
- `docs/requirement/demo sửa.docx` - góp ý của khách trên bản demo tháng 11/2026 (mục A dưới đây).

Khách chốt (2026-12-10): làm toàn bộ phần nghiệp vụ trong một đợt, **AI làm sau cùng**, bàn giao và nghiệm thu một lần. Vẫn nên demo cho khách định kỳ 2–3 tuần để lấy góp ý sớm.

Máy chủ (khách trang bị): Core Ultra 7 270K Plus, RTX 5060 Ti 16GB, RAM 64GB, SSD 1TB. Các máy trạm dùng trình duyệt qua LAN.

Nguyên tắc thiết kế để AI gắn vào sau không phải sửa: mọi chức năng nhập liệu đi qua **bản nháp → xác nhận**; mỗi bản ghi lưu **nguồn** (nhập tay, Excel, sau này AI / văn bản); quy tắc nghiệp vụ, hạn, thống kê chạy được khi AI ngừng.

Câu hỏi cần khách chốt: `docs/xac-nhan-nghiep-vu.md`, mục "Chờ xác nhận" (mã Q).

Thứ tự làm: **A1–A2 → B → C → E1–E2 → D1 → D3, B9 → D2, D4–D7 → E3–E7 → F → G**.

---

## Đã có (đến 2026-11-26)

- Đăng nhập, phiên, khoá đăng nhập sai, đổi mật khẩu.
- Tổ chức: đơn vị, người dùng, vai trò, quyền, phân công Phó ban phụ trách trợ lý; nhập đơn vị / người dùng từ Excel.
- Nhiệm vụ: mã tự sinh `TMKH-2026-001`; giao (Trưởng ban, Phó ban trong phạm vi); tự khai + duyệt 2 cấp; chuyển tiếp / thu hồi người xử lý chính; cập nhật tiến độ; người phối hợp cho ý kiến, đánh dấu xong phần mình; báo hoàn thành + xác nhận 2 cấp + mức đánh giá; trả lại 2 hướng; huỷ kèm lý do; lịch sử chỉ ghi thêm; phân quyền xem.
- Tệp đính kèm (GridFS) có độ mật, xem trực tuyến PDF / Word / Excel / ảnh.
- Thông báo (chuông).

## A. Góp ý trực tiếp trên bản demo (`demo sửa.docx`)

- [x] A1. Trưởng ban và quản trị hệ thống là **một người**: một tài khoản tick cả "Quản trị hệ thống" và "Trưởng ban" (phải có đơn vị). Quản trị hệ thống có mọi quyền quản trị, còn quyền nghiệp vụ `task.*` chỉ lấy từ vai trò nghiệp vụ người đó giữ thêm (`RolesService.getEffectivePermissions`, dùng chung cho guard và danh sách quyền gửi client). Tài khoản chỉ có vai trò quản trị không còn thấy menu nhiệm vụ. Khách chốt Q1 ngày 2026-12-10; tài khoản test `truongban` đã giữ cả hai vai trò.
- [ ] A2. Chức danh điều chỉnh được. (Q2)
- [ ] A3. Phân loại kế hoạch để theo dõi: dài hạn, năm, quý, tháng, tuần, đột xuất, ngân sách (có dự toán), huấn luyện, ATVSLĐ, CVĐ50, quản lý văn bản. Bấm vào một loại → đã làm gì, kết quả, ai chậm, mục lục ngân sách nào chậm; trong quý có mấy nội dung, đã làm, còn tồn. (làm cùng B1, C, E1; Q3)
  - Phần lớn đã có: kỳ (năm/quý/tháng/tuần) ở Kế hoạch, lĩnh vực (B1) lọc được ở Tổng quan. Còn: ngân sách / mục lục (D1), loại "dài hạn", "đột xuất".
- [ ] A4. Bảng điểm KPI theo quy chế. (làm cùng E4; Q4)
- [ ] A5. Dữ liệu tham khảo (các quy trình). (làm cùng D6)
- [ ] A6. Bàn giao khi đi phép / công tác: việc nào giao ai, có xác nhận của Trưởng ban và người nhận. (làm cùng D7)
- [ ] A7. TV hiển thị nhiệm vụ của từng người theo khu vực. (làm cùng E5; Q5)

## B. Nhiệm vụ - trường và luồng còn thiếu

- [x] B1. Trường lĩnh vực (mặt công tác), kỳ kế hoạch, sản phẩm đầu ra.
  - Danh mục lĩnh vực ở Tổ chức → Lĩnh vực (quyền `catalog.manage`): thêm, đổi tên, thứ tự, ngừng dùng (không xoá để dữ liệu cũ vẫn hiện tên). Có sẵn 14 lĩnh vực mặc định (KH, NS, MS, PH, VB, HL, HT, AT, CVĐ50, XM, KT, ĐT, KP, Khác) - chờ khách chốt danh mục chính thức (Q3).
  - Nhiệm vụ và nội dung kế hoạch có trường lĩnh vực + sản phẩm đầu ra; lọc theo lĩnh vực ở danh sách nhiệm vụ, kế hoạch, Tổng quan. Kỳ kế hoạch lấy từ kế hoạch mà nhiệm vụ gắn vào (C).
  - Tạm hiểu Q3: một nhiệm vụ có cả kỳ (qua kế hoạch) và lĩnh vực; tiến độ theo lĩnh vực = tỉ lệ nhiệm vụ đã xong.
- [x] B2. Hạn gốc / hạn điều chỉnh + đề nghị gia hạn có xác nhận, lưu lịch sử, đếm số lần gia hạn (C6). Trường `originalDueDate`, `extensionCount`, `extensionRequest`; người xử lý chính / chủ trì đề nghị (hạn mới + lý do), Trưởng ban đồng ý (được đặt hạn khác) hoặc không đồng ý (bắt buộc lý do); người giao sửa lùi hạn cũng đếm một lần gia hạn; báo hoàn thành / huỷ thì xoá đề nghị đang chờ. Dữ liệu cũ chưa có hạn gốc: lần đổi hạn đầu tiên chụp hạn cũ làm hạn gốc.
- [x] B3. Công việc thành phần có trọng số hoặc mốc; tiến độ tổng hợp tính từ phần đã xác nhận (đề cương DEMO 02).
  - Đã làm: chủ trì / người giao chia phần (tên, trọng số tổng 100%, sản phẩm, hạn). Người xử lý cập nhật tiến độ từng phần. Người giao / Trưởng ban xác nhận phần đạt 100%.
  - Tiến độ chung = Σ trọng số × tiến độ phần. "Đã xác nhận" = Σ trọng số các phần đã xác nhận. Có phần thì không nhập tiến độ tay.
- [x] B4. Trạng thái "chưa thực hiện", "chờ phối hợp"; cờ quá hạn tính ở server, không làm mất trạng thái chờ phối hợp.
  - Đã làm: workState là trạng thái con của "Đang thực hiện" (luồng duyệt giữ nguyên). Giao xong là "Chưa thực hiện"; cập nhật tiến độ thì sang "Đang thực hiện".
  - "Chờ phối hợp" ghi rõ đang chờ ai / việc gì; "Tiếp tục" để quay lại.
  - Quá hạn là cờ riêng do server tính, hiện cùng trạng thái. Lọc danh sách theo cả ba trạng thái con.
- [x] B5. Lọc theo loại, mức ưu tiên, người (chủ trì / xử lý / phối hợp - Trưởng ban, Phó ban), khoảng hạn, quá hạn, chờ duyệt gia hạn. Lọc theo lĩnh vực, kỳ thêm khi làm B1.
- [ ] B6. Nhập nhanh: lưu nháp, kiểm tra trùng, xác nhận lưu (DEMO 06).
- [ ] B7. Nhập Excel hàng loạt: ánh xạ cột theo mẫu, xem trước, kiểm tra mã / định dạng / trùng.
- [ ] B8. Việc định kỳ: thiết lập một lần, mỗi kỳ sinh đúng một bản ghi.
- [ ] B9. Nhiệm vụ dài hạn: mốc, việc phụ thuộc, biểu đồ Gantt (DEMO 03).

## C. Kế hoạch năm → quý → tháng → tuần

- [x] C1. Tạo kế hoạch các cấp; nhiệm vụ gắn vào kế hoạch; ghi nhận nhiệm vụ cấp trên giao làm căn cứ.
  - Đã làm: menu "Kế hoạch" (quyền mới `plan.view` cho cả Ban, `plan.manage` cho Trưởng ban, Phó ban). Lưới năm / quý / tháng / tuần theo năm; bấm ô trống để lập.
  - Mã kỳ `KH-2026`, `KH-2026-Q1`, `KH-2026-T03`, `KH-2026-W05`; mã nội dung `KH-2026-Q1.03`. Tuần theo ISO (thứ Hai – Chủ nhật), thuộc tháng chứa ngày thứ Năm của tuần.
  - Nội dung: chủ trì, hạn, sản phẩm, trọng số, căn cứ, ghi chú. "Nhiệm vụ cấp trên giao" bắt buộc ghi căn cứ.
  - Gắn nhiệm vụ có sẵn, hoặc "Giao nhiệm vụ từ nội dung này" (điền sẵn nội dung, chủ trì, hạn, căn cứ rồi tự gắn). Trang nhiệm vụ hiện "Thuộc kế hoạch".
  - Trưởng ban ban hành kế hoạch. Mọi thao tác ghi vào lịch sử kế hoạch, chỉ ghi thêm.
- [x] C2. Kế thừa: lọc từ kỳ trên xuống, liên kết mã gốc, giữ lịch sử.
  - Đã làm: nút "Kế thừa / đề xuất" liệt kê nội dung kỳ trên chưa xong và chưa có ở kỳ này. Chọn sẵn mục có hạn trong kỳ hoặc đã quá hạn.
  - Bản kế thừa giữ mã gốc, hạn gốc, liên kết về nội dung nguồn và các nhiệm vụ đã gắn.
  - Nội dung đã được kế thừa / chuyển đi thì không xoá được, để giữ lịch sử.
- [x] C3. Kế hoạch tuần tự đề xuất: việc đến hạn từ kế hoạch cấp trên, việc tồn kỳ trước, việc định kỳ, mốc dài hạn, việc phát sinh; người dùng duyệt. Chuyển sang tuần sau giữ hạn gốc.
  - Đã làm: cùng hộp thoại đề xuất, cho mọi cấp: (1) kỳ trên, (2) tồn kỳ trước cùng cấp (chuyển sang, giữ hạn gốc, kỳ cũ ghi "đã chuyển sang ..."), (3) nhiệm vụ đang mở đến hạn trong kỳ mà chưa gắn. Người dùng tick chọn rồi mới đưa vào.
  - Còn thiếu: việc định kỳ (chờ B8) và mốc dài hạn (chờ B9) - thêm vào đề xuất khi làm hai mục đó.
- [x] C4. Tiến độ kế hoạch tự tính từ nhiệm vụ con.
  - Đã làm: tiến độ nội dung = trung bình tiến độ nhiệm vụ gắn vào (hoàn thành = 100%, bỏ nhiệm vụ huỷ). Không có nhiệm vụ thì lấy trung bình trọng số các nội dung kế thừa ở kỳ dưới; đã chuyển kỳ thì theo bản chuyển tiếp.
  - Tiến độ kế hoạch = trung bình theo trọng số các nội dung. Trạng thái nội dung: hoàn thành / quá hạn / đang thực hiện / chưa triển khai.

## D. Phân hệ mới

- [ ] D1. Ngân sách: dự toán theo nội dung (mục lục), điều chỉnh, cam kết, thanh toán, quyết toán; `chưa cam kết = dự toán điều chỉnh − đã chi − cam kết chưa chi`; chống trùng giao dịch; tiến độ chi thực tế so với kế hoạch; ai chậm, mục nào chậm (A3). Lưu tiền bằng số nguyên (đồng). (Q6)
- [ ] D2. Mua sắm, hợp đồng: mốc dự toán → phê duyệt → hợp đồng → nghiệm thu → thanh toán → lưu hồ sơ; liên kết mã nội dung chi và mã nhiệm vụ. Không đồng nhất tiến độ thủ tục với tỷ lệ giải ngân.
- [ ] D3. Công tác phối hợp: đầu mối (có thể ngoài hệ thống), ngày gửi, hạn phản hồi, lịch sử đôn đốc, kết quả. Chờ phối hợp vẫn giữ hạn gốc. (Q7)
- [x] D4. Hồ sơ theo dõi dùng chung cho phân hệ 07–14 (huấn luyện, hội thi, ATVSLĐ/PCCC, CVĐ50, xe máy, kho trạm, đề tài sáng kiến, kết luận khắc phục): hồ sơ + mốc hạn + checklist thành phần + kết quả / khắc phục + minh chứng. (Q8)
  - Menu "Hồ sơ chuyên ngành", 8 tab (mỗi tab ghi số hồ sơ đang mở, chấm đỏ khi có hạn quá). Mã `HS-HL-2026-001`, đánh số theo phân hệ, theo năm.
  - Khung chung: thông tin, người phụ trách, lĩnh vực (tự gắn theo phân hệ), thời gian; mốc (đánh dấu xong → tiến độ); mục kiểm tra Đạt / Không đạt (không đạt bắt buộc biện pháp khắc phục, có hạn và ngày đã khắc phục); tệp minh chứng; giao / gắn nhiệm vụ; kết luận khi đóng; lịch sử.
  - Thuộc tính riêng mỗi phân hệ là đề xuất, khai trong `server/src/modules/dossiers/dossier-kinds.ts` (chờ Q8). Thêm / bớt chỉ sửa bảng đó. Hạn đăng kiểm, bảo hiểm, bảo dưỡng xe, hạn kiểm kê kho, hạn kiểm tra PCCC được nhắc hạn.
  - Nhắc hạn: mốc chưa xong, hạn thuộc tính, hạn khắc phục - cùng ngưỡng với nhiệm vụ (E2); báo người phụ trách + người lập, quá hạn báo thêm Trưởng ban.
  - Quyền: `dossier.view` (cả Ban), `dossier.manage` (Trưởng ban, Phó ban: lập, đóng, mở lại, đổi người phụ trách). Người phụ trách tự cập nhật mốc, kiểm tra, tệp, nhiệm vụ.
  - Trang nhiệm vụ hiện mục "Thuộc hồ sơ".
- [ ] D5. Văn bản, báo cáo: biểu mẫu, phiên bản, kỳ báo cáo, lịch rà soát.
- [ ] D6. Thư viện tài liệu + tìm kiếm (gồm quy trình tham khảo - A5).
- [ ] D7. Bàn giao công việc (A6).

## E. Theo dõi, điều hành, báo cáo

- [x] E1. Màn hình điều hành (thay trang Tổng quan đang trống): ô chỉ tiêu (quá hạn không cộng trùng nhóm đang làm), lọc kỳ / lĩnh vực / người / trạng thái, tiến độ theo lĩnh vực theo trọng số, ô ngân sách, 4 nhóm cảnh báo (quá hạn, đến hạn 7 ngày, chờ phối hợp, hồ sơ chờ xác nhận - được giao nhau, không cộng thành tổng).
  - Đã làm: trang Tổng quan theo phạm vi xem của từng người. 7 ô loại trừ nhau, cộng đúng tổng: quá hạn / chưa thực hiện / đang thực hiện / chờ phối hợp / chờ xác nhận / chờ duyệt / hoàn thành (kèm số đúng hạn).
  - Lọc kỳ (tuần / tháng / quý / năm này, tính cả việc tồn), loại, người (Trưởng ban, Phó ban). 4 nhóm cảnh báo, mỗi nhóm có số và 8 việc gấp nhất.
  - Bảng theo người xử lý chính; tiến độ theo loại; tiến độ kế hoạch các kỳ hiện tại.
  - Đã thêm lọc và thẻ "Theo lĩnh vực" (B1) - bấm một lĩnh vực để lọc cả trang. Còn chờ: ô ngân sách (D1).
- [x] E2. Cảnh báo, nhắc việc: còn 5 ngày, còn 2 ngày, đến hạn, quá hạn; ngưỡng cấu hình được; thông báo không gửi trùng (C7).
  - Đã làm: nhắc hạn chạy mỗi giờ và lúc khởi động server, gửi vào chuông thông báo. Mỗi mốc có khoá chống trùng theo nhiệm vụ / hạn / mốc; gia hạn thì nhắc lại theo hạn mới. Server tắt đúng hôm có mốc thì lần chạy sau vẫn nhắc.
  - Quá hạn báo thêm chủ trì, người giao, Phó ban phụ trách, Trưởng ban (theo C7), nhắc lại mỗi N ngày.
  - Trưởng ban chỉnh ngưỡng ở nút "Ngưỡng cảnh báo" trên trang Tổng quan: mốc trước hạn (mặc định 5, 2), nhắc ngày đến hạn, quá hạn, chu kỳ nhắc lại (mặc định 3 ngày), cửa sổ "đến hạn trong" (mặc định 7).
- [ ] E3. Lịch công tác theo ngày / tuần / tháng / quý / năm; màu theo mức cảnh báo.
- [ ] E4. Thống kê, KPI theo người và theo kỳ; bảng điểm theo quy chế (A4); trọng số cấu hình được; xuất Excel. Ghi rõ: số liệu tham khảo, không tự quyết định thi đua.
- [ ] E5. Màn hình TV: tài khoản chỉ đọc, xoay vòng trang, nhiệm vụ theo từng người / khu vực (A7); không bao giờ nhận điểm KPI.
- [ ] E6. Báo cáo định kỳ tuần / tháng / quý / năm: kết quả từng cán bộ, tồn đọng, chuyển tiếp; xuất Word / Excel / PDF.
- [ ] E7. Xuất bộ hồ sơ ngoại tuyến (tệp + danh mục).

## F. Hệ thống, triển khai

- [ ] F1. Tạo quản trị đầu tiên từ `.env`, bỏ route đăng ký công khai.
- [ ] F2. HTTPS nội bộ (bắt buộc cho micro ở phần AI), tên miền LAN.
- [ ] F3. Sao lưu tự động CSDL + tệp, chạy thử khôi phục.
- [ ] F4. Tài liệu cài đặt, hướng dẫn sử dụng.

## G. Trợ lý AI (làm sau cùng)

- [ ] G1. Hạ tầng: Ollama + Qwen3-8B trên máy chủ, chỉ nghe `127.0.0.1`; backend gọi qua chức năng chỉ đọc theo quyền; ghi qua bản nháp + xác nhận.
- [ ] G2. Bóc tách nhiệm vụ từ đoạn văn / Word / PDF; lưu nguồn trang / mục; không tự điền người, hạn, số liệu không nêu.
- [ ] G3. RAG trên thư viện tài liệu, có dẫn nguồn; nội dung tệp không được coi là lệnh.
- [ ] G4. Giọng nói hai chiều (Whisper / PhoWhisper + TTS tiếng Việt), bấm để nói, sửa lời nhận dạng, không lưu âm thanh mặc định.
- [ ] G5. Bản tổng hợp đầu ngày, dự thảo báo cáo - số liệu lấy bằng truy vấn, AI chỉ diễn giải.
