# Checklist tính năng đã làm (đến 2026-12-10)

Đối chiếu với 3 nguồn yêu cầu:
- **[KPI]**: `Sáng kiến KPI.docx` cùng các ý khách đã chốt trong `xac-nhan-nghiep-vu.md`.
- **[DEMO]**: góp ý trên bản demo, `demo sửa.docx`.
- **[ĐC]**: đề cương bổ sung, `Tong_hop_yeu_cau_va_demo_Tro_ly_AI_TMKH.docx`.

Ô `[ ]` để đánh dấu khi đã kiểm tra trên giao diện. Tài khoản thử: `docs/tai-khoan-test.md`. Mục nào có ghi **(mới)** là vừa làm đợt này và chưa mở thử trên giao diện.

---

## 1. Hệ thống, tài khoản [KPI]

- [ ] Đăng nhập, đăng xuất. Phiên hết hạn thì tự làm mới.
- [ ] Đăng nhập sai nhiều lần thì bị khoá tạm. Quản trị xem và mở khoá được.
- [ ] Đăng nhập lần đầu bằng mật khẩu mặc định thì bị bắt đổi mật khẩu (khách chốt 2026-12-10).
- [ ] Đổi mật khẩu, sửa hồ sơ cá nhân (Cài đặt).
- [ ] Thông báo trên chuông: số chưa đọc, đánh dấu đã đọc, trang xem tất cả.
- [ ] Tệp đính kèm có nhãn độ mật (chỉ là nhãn, không mã hoá - [DEMO] D3). Xem trực tuyến PDF / Word / Excel / ảnh.

## 2. Tổ chức, phân quyền [KPI] [DEMO]

- [ ] Đơn vị: thêm, sửa, xoá, nhập từ Excel.
- [ ] Người dùng: thêm, sửa, khoá, nhập từ Excel.
- [ ] Vai trò, quyền: gán quyền cho vai trò, gán vai trò cho người.
- [ ] Phân công phụ trách: Trưởng ban chọn Phó ban phụ trách từng trợ lý.
- [ ] **A1** Trưởng ban kiêm quản trị hệ thống trên **một** tài khoản (`truongban`). Tài khoản chỉ có vai trò quản trị thì không thấy menu nghiệp vụ.
- [ ] Menu "Kế hoạch" hiện cho cả Ban. Chỉ Trưởng ban, Phó ban thấy các nút lập / sửa. **(mới)**

## 3. Giao nhiệm vụ - từ trên xuống [KPI] G1–G4, K1

- [ ] Trưởng ban giao: một chủ trì, người phối hợp, nội dung, căn cứ, loại, mức ưu tiên, ngày bắt đầu, hạn, tệp.
- [ ] Trưởng ban giao thẳng cho trợ lý được. Ô chọn người xếp Phó ban trước.
- [ ] Phó ban chỉ giao cho trợ lý mình phụ trách. Server cũng chặn.
- [ ] Mã tự sinh `TMKH-2026-001`, đếm lại mỗi năm.
- [ ] Người giao sửa được nhiệm vụ. Mọi thay đổi ghi lịch sử, hiện giá trị trước và sau.

## 4. Tự khai - từ dưới lên [KPI] S1–S9

- [ ] Trợ lý / Phó ban tự khai việc phát sinh hoặc việc đã làm, kèm kết quả và tệp. Lưu nháp được.
- [ ] Gửi qua 2 cấp: Phó ban phụ trách duyệt, Trưởng ban chốt. Trợ lý trực thuộc Trưởng ban, hoặc Phó ban tự khai, thì lên thẳng Trưởng ban.
- [ ] Phó ban đề xuất loại và mức khi duyệt; Trưởng ban giữ hoặc sửa khi chốt.
- [ ] Trả lại bắt buộc lý do. Trưởng ban chọn trả về Phó ban hoặc về người lập (S7).
- [ ] Rút lại bản tự khai khi chưa ai duyệt.

## 5. Thực hiện, hoàn thành [KPI] C1–C9

- [ ] Chỉ người xử lý chính cập nhật tiến độ (bấm nhanh 0/25/50/75/100 hoặc nhập số) và báo hoàn thành.
- [ ] Phó ban chủ trì chuyển tiếp cho trợ lý mình phụ trách, và thu hồi lại được.
- [ ] Người phối hợp cho ý kiến và bấm "Xong phần việc của tôi" (bỏ đánh dấu được).
- [ ] Mọi người xem được nhiệm vụ đều cho ý kiến kèm tệp trên dòng thời gian.
- [ ] Báo hoàn thành → xác nhận 2 cấp → chọn mức đánh giá (Xuất sắc / Tốt / Hoàn thành / Không hoàn thành), hoặc trả lại.
- [ ] Huỷ kèm lý do, không bao giờ xoá. Việc đã hoàn thành thì không huỷ được.
- [ ] Phạm vi xem đúng vai trò: Trưởng ban xem cả Ban; Phó ban xem việc của mình và trợ lý mình phụ trách; trợ lý xem việc mình tham gia.
- [ ] Bước tiến trình (stepper) và dòng thời gian trên trang chi tiết.

## 6. Bổ sung cho nhiệm vụ [ĐC] nhóm B

- [ ] **B2 / C6** Đề nghị gia hạn: người xử lý / chủ trì nêu hạn mới và lý do. Trưởng ban đồng ý (đặt được hạn khác) hoặc không đồng ý (bắt buộc lý do).
  - [ ] Giữ "hạn gốc", hiện số lần gia hạn.
  - [ ] Người giao sửa lùi hạn cũng tính một lần gia hạn.
- [ ] **B3** Công việc thành phần: chia phần có trọng số (tổng 100%), sản phẩm, hạn; có nút chia đều.
  - [ ] Người xử lý cập nhật tiến độ từng phần.
  - [ ] Người giao / Trưởng ban xác nhận phần đạt 100%, và bỏ xác nhận được.
  - [ ] Tiến độ chung tự tính từ các phần; hiện thêm "đã xác nhận %".
- [ ] **B4** Trạng thái "Chưa thực hiện" (vừa giao) và "Chờ phối hợp" (ghi rõ chờ ai, việc gì), có nút "Tiếp tục thực hiện".
  - [ ] Quá hạn là cờ riêng, hiện song song với trạng thái.
- [ ] **B5** Bộ lọc danh sách: trạng thái (gồm 3 trạng thái con), loại, mức ưu tiên, người, khoảng hạn, quá hạn, chờ duyệt gia hạn; có nút "Bỏ lọc".

## 7. Kế hoạch năm → quý → tháng → tuần [ĐC] nhóm C **(mới)**

- [ ] **C1** Lưới kế hoạch theo năm (năm / 4 quý / 12 tháng / 52–53 tuần). Bấm ô trống để lập; kỳ hiện tại có viền nổi.
- [ ] **C1** Nội dung kế hoạch: chủ trì, hạn, sản phẩm, trọng số, căn cứ, ghi chú. "Nhiệm vụ cấp trên giao" bắt buộc có căn cứ.
- [ ] **C1** Từ một nội dung:
  - [ ] "Giao nhiệm vụ từ nội dung này": điền sẵn rồi tự gắn.
  - [ ] "Gắn nhiệm vụ có sẵn".
  - [ ] Bỏ gắn nhiệm vụ.
- [ ] **C1** Trang nhiệm vụ hiện mục "Thuộc kế hoạch".
- [ ] **C1** Trưởng ban ban hành kế hoạch. Lịch sử kế hoạch chỉ ghi thêm.
- [ ] **C2** "Kế thừa / đề xuất" từ kỳ trên. Bản kế thừa giữ mã gốc, hạn gốc và các nhiệm vụ đã gắn.
- [ ] **C2** Nội dung đã kế thừa / chuyển đi thì không xoá được.
- [ ] **C3** Đề xuất thêm việc tồn kỳ trước (giữ hạn gốc, kỳ cũ ghi "đã chuyển sang ...") và nhiệm vụ đến hạn trong kỳ chưa gắn. Đã chọn sẵn các mục nên đưa vào.
- [ ] **C4** Tiến độ nội dung và kế hoạch tự tính từ nhiệm vụ / kỳ dưới. Trạng thái nội dung: hoàn thành / quá hạn / đang thực hiện / chưa triển khai.
- [ ] Nút chuyển kỳ trước / kỳ trên / kỳ sau. Thẻ "Kế hoạch kỳ dưới" kèm tiến độ.

## 8. Điều hành, cảnh báo [ĐC] nhóm E **(mới)**

- [ ] **E1** Trang Tổng quan: 7 ô chỉ tiêu cộng đúng tổng (quá hạn không đếm trùng), số việc hoàn thành đúng hạn.
- [ ] **E1** Lọc theo kỳ (tuần / tháng / quý / năm này), loại, người.
- [ ] **E1** 4 nhóm cảnh báo: quá hạn, đến hạn trong 7 ngày, chờ phối hợp, chờ duyệt / xác nhận / gia hạn. Bấm việc thì mở chi tiết.
- [ ] **E1** Bảng theo người xử lý; tiến độ theo loại; tiến độ kế hoạch các kỳ hiện tại.
- [ ] **E2 / C7** Nhắc hạn tự động vào chuông (chạy mỗi giờ):
  - [ ] Còn 5 ngày, còn 2 ngày, đến hạn: báo người xử lý.
  - [ ] Quá hạn: báo thêm chủ trì, người giao, Phó ban phụ trách, Trưởng ban; nhắc lại mỗi 3 ngày.
  - [ ] Không gửi trùng; gia hạn thì nhắc lại theo hạn mới.
- [ ] **E2** Trưởng ban chỉnh ngưỡng ở nút "Ngưỡng cảnh báo". Người khác chỉ xem.

## 9. Lĩnh vực (mặt công tác) [ĐC] B1 **(mới)**

- [ ] Tổ chức → Lĩnh vực (`truongban`): danh mục 14 lĩnh vực có sẵn. Thêm, đổi tên, đổi thứ tự, bật / tắt "Đang dùng".
- [ ] Giao nhiệm vụ, tự khai, sửa nhiệm vụ: chọn lĩnh vực, nhập "Sản phẩm đầu ra". Lịch sử ghi lại khi đổi.
- [ ] Trang chi tiết nhiệm vụ hiện Lĩnh vực, Sản phẩm đầu ra.
- [ ] Danh sách nhiệm vụ lọc theo lĩnh vực.
- [ ] Nội dung kế hoạch có lĩnh vực; lọc nội dung theo lĩnh vực; "Giao nhiệm vụ từ nội dung này" mang theo lĩnh vực, sản phẩm. Kế thừa xuống kỳ dưới giữ lĩnh vực.
- [ ] Tổng quan: lọc theo lĩnh vực, thẻ "Theo lĩnh vực" (bấm để lọc cả trang).
- [ ] Lĩnh vực đã tắt không còn trong ô chọn, nhưng nhiệm vụ cũ vẫn hiện đúng tên.

## 10. Hồ sơ chuyên ngành [ĐC] D4, phân hệ 07–14 **(mới)**

- [ ] Menu "Hồ sơ chuyên ngành", 8 tab. Tab ghi số hồ sơ đang mở; chấm đỏ khi có hồ sơ có hạn đã quá.
- [ ] Lọc Đang theo dõi / Đã đóng / Tất cả; tìm theo mã, tên.
- [ ] Trưởng ban / Phó ban "Lập hồ sơ": tên, phụ trách, lĩnh vực (để trống thì tự lấy theo phân hệ), thời gian, thông tin riêng của phân hệ, căn cứ, mô tả, tệp. Mã tự sinh `HS-HL-2026-001`.
- [ ] Trang chi tiết - "Cập nhật mốc": thêm / sửa / xoá mốc, tick đã xong → tiến độ %.
- [ ] "Cập nhật" mục kiểm tra: Đạt / Không đạt / Chưa kiểm tra; không đạt bắt buộc biện pháp khắc phục, có hạn khắc phục, ngày đã khắc phục.
- [ ] "Giao nhiệm vụ" từ hồ sơ (điền sẵn, tự gắn), "Gắn có sẵn", bỏ gắn. Trang nhiệm vụ hiện "Thuộc hồ sơ".
- [ ] Thẻ "Hạn cần theo dõi": mốc chưa xong, hạn đăng kiểm / bảo hiểm..., hạn khắc phục; quá hạn có chấm đỏ.
- [ ] Nhắc hạn vào chuông cho người phụ trách + người lập (quá hạn báo thêm Trưởng ban), theo ngưỡng ở "Ngưỡng cảnh báo".
- [ ] Người phụ trách (trợ lý) sửa được nội dung hồ sơ mình, không đổi được người phụ trách, không đóng được hồ sơ.
- [ ] Đóng hồ sơ kèm kết luận → thôi nhắc, không sửa được; "Mở lại".

---

## Theo 15 phân hệ của đề cương bổ sung

| TT | Phân hệ | Tình trạng | Đã có | Còn thiếu (mục kế hoạch) |
|---|---|---|---|---|
| 01 | Kế hoạch, nhiệm vụ | **Phần lớn xong** | Kế hoạch năm / quý / tháng / tuần, kế thừa; nhiệm vụ thành phần; hạn gốc, gia hạn; kết quả, đánh giá; lĩnh vực (B1) | Nhập nhanh, nhập Excel, việc định kỳ (B6–B8) |
| 02 | Ngân sách | Chưa làm | - | D1, làm tiếp theo; mẫu biểu chờ Q6 |
| 03 | Mua sắm, hợp đồng | Chưa làm | - | D2 |
| 04 | Nhiệm vụ dài hạn | Một phần | Chia phần có trọng số, sản phẩm, hạn từng phần | Mốc, việc phụ thuộc, Gantt (B9) |
| 05 | Công tác phối hợp | Một phần | Người phối hợp trong Ban; trạng thái "chờ phối hợp" | Đầu mối (cả ngoài hệ thống), ngày gửi, hạn phản hồi, đôn đốc (D3, Q7) |
| 06 | Văn bản, báo cáo | Một phần | Tệp đính kèm có độ mật, xem trực tuyến; căn cứ trên nhiệm vụ / kế hoạch | Biểu mẫu, phiên bản, kỳ báo cáo, lịch rà soát (D5) |
| 07 | Huấn luyện | **Đã có khung** | Tab "Huấn luyện" trong Hồ sơ chuyên ngành: mốc, kiểm tra, minh chứng, nhiệm vụ; đối tượng, quân số, địa điểm | Trường riêng chờ khách chốt (Q8) |
| 08 | Hội thi, kiểm tra | **Đã có khung** | Tab riêng; cấp tổ chức, đơn vị kiểm tra, xếp loại | Q8 |
| 09 | ATVSLĐ, PCCC | **Đã có khung** | Tab riêng; khu vực, phương án, hạn kiểm tra định kỳ (có nhắc) | Q8 |
| 10 | Cuộc vận động 50 | **Đã có khung** | Tab riêng; tiêu chí ở mục kiểm tra | Q8 |
| 11 | Xe máy, vận tải | **Đã có khung** | Tab riêng; biển số, loại xe, lái xe; hạn đăng kiểm / bảo hiểm / bảo dưỡng (có nhắc) | Q8 |
| 12 | Kho, trạm | **Đã có khung** | Tab riêng; vị trí, thủ kho, hạn kiểm kê (có nhắc) | Q8 |
| 13 | Đề tài, sáng kiến | **Đã có khung** | Tab riêng; loại, cấp, chủ nhiệm, kinh phí, nghiệm thu | Q8 |
| 14 | Kết luận, khắc phục | **Đã có khung** | Tab riêng; số kết luận, cơ quan; tồn tại → biện pháp → hạn → ngày khắc phục | Q8 |
| 15 | Đánh giá kết quả | Một phần | Mức đánh giá khi xác nhận; Tổng quan thống kê theo người, theo loại, đúng hạn | Bảng điểm KPI theo quy chế, xuất Excel (E4, Q4); báo cáo định kỳ (E6) |

## Chưa làm

| Mục | Nội dung | Vướng |
|---|---|---|
| A2 | Điều chỉnh chức danh | Chờ khách trả lời Q2 |
| A3 | Loại kế hoạch "dài hạn", "đột xuất", "ngân sách" (kỳ và lĩnh vực đã có) | Danh mục chính thức chờ Q3; ngân sách theo D1 |
| B6 | Nhập nhanh: nháp, kiểm tra trùng, xác nhận | - |
| B7 | Nhập nhiệm vụ hàng loạt từ Excel | - |
| B8 | Việc định kỳ (sinh mỗi kỳ một bản) | - |
| B9 | Nhiệm vụ dài hạn: mốc, phụ thuộc, Gantt | - |
| D1 | Ngân sách: dự toán, cam kết, thanh toán, quyết toán; ô ngân sách trên Tổng quan | Mẫu biểu chờ Q6 (làm tiếp theo) |
| D2 | Mua sắm, hợp đồng | - |
| D3 | Công tác phối hợp: đầu mối, hạn phản hồi, đôn đốc | Q7 |
| D5, D6 / A5 | Văn bản, báo cáo; thư viện tài liệu, quy trình tham khảo | - |
| D7 / A6 | Bàn giao khi đi phép, công tác | - |
| E3 | Lịch công tác | - |
| E4 / A4 | Thống kê KPI, bảng điểm theo quy chế, xuất Excel | Quy chế, trọng số chờ Q4 |
| E5 / A7 | Màn hình TV | "Khu vực" chờ Q5 |
| E6, E7 | Báo cáo định kỳ Word / Excel / PDF; xuất bộ hồ sơ | - |
| F1–F4 | Triển khai: quản trị đầu tiên từ `.env`, HTTPS nội bộ, sao lưu, tài liệu | - |
| G | Trợ lý AI | Làm sau cùng (khách chốt) |
