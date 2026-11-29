# daily-learning-heart-admin

Admin dashboard for Daily Learning Heart: app data, sources, runs, SLOs, usage

Trang riêng: <https://ledinhduy281.github.io/daily-learning-heart-admin/>. Trang công khai chỉ có trạng thái kỹ thuật; số liệu sử dụng không xuất hiện trong GitHub Pages, workflow, artifact hay repo. Trang không thay đổi URL, dữ liệu hoặc workflow của app hiện tại.

## Bật trang trạng thái

1. Trong repo **daily-learning-heart-admin** (public), chọn **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Cho phép Actions chạy workflow. Workflow tự kiểm tra, ghi `history.json` lên `main` với quyền `contents: write` rồi triển khai. Nếu bật quy tắc bảo vệ `main`, cần cho phép GitHub Actions cập nhật lịch sử hoặc tách nhánh lưu lịch sử trước khi bật quy tắc.
3. Trong **Actions → Monitor and deploy admin status**, bấm **Run workflow** trên `main`; mở link ở job deploy.

GitHub Actions lấy mẫu nhiều lần giờ VN, bắt đầu 06:47. Bài học phải có trên Pages **trước 07:30**; evidence lấy ngày UTC tương ứng ngày VN và phải có **trước 10:00**. Snapshot đúng ngày nhưng thiếu một nguồn vẫn được tính đúng hạn và hiển thị **thiếu một phần**. Live cũ trong phép đo sau hạn là trễ; không có phép đo hoặc lần đầu thấy dữ liệu mới sau hạn là **chưa xác định**, không suy diễn. Tỷ lệ hiển thị trên số ngày đo được, cạnh độ phủ 30 ngày; không kết luận đạt 95% nếu còn ngày chưa xác định. Lượt cron có thể đến trễ hoặc không chạy; không SLA. So sánh trạng thái trên `main` và Pages, không coi workflow xanh là dữ liệu đã xuất bản.

Các tab Tổng quan, Dữ liệu ứng dụng, Nguồn dữ liệu, GitHub Actions và Mục tiêu vận hành dùng lịch sử quan sát trong 30 ngày. Dữ liệu biểu đồ mới bắt đầu từ khi bật thu thập, không điền lại ngày cũ. Giờ đầu tiên thấy bài là giờ lấy mẫu, không phải giờ xuất bản. Thời lượng workflow tính từ lúc bắt đầu đến khi job cuối kết thúc; thiếu mốc thì không vẽ. Số quiz hợp lệ trong lịch sử dùng hai tệp validator từ Pages với SHA-256 được duyệt trong `collect.mjs`; khi mã validator đổi, xem lại các tệp mới rồi cập nhật mã băm. Nếu chưa khớp, lịch sử vẫn ghi số bộ đã lưu và để trống số hợp lệ. Tab Sử dụng không tải hoặc hiển thị số người dùng công khai.

## KTANE: thiết lập bộ đếm riêng tư

1. [Tạo Google Sheet riêng](https://sheets.new), đổi tên tab đầu tiên thành **Usage**. Không bật chia sẻ link. Lấy ID giữa `/d/` và `/edit` trong URL.
2. [Tạo Apps Script project mới](https://script.google.com/home/projects/create) tên **DLH Usage Collector**. Dán `apps_script/collector/Code.gs` vào `Code.gs`. **Project Settings → Script properties**: đặt `USAGE_SHEET_ID` và `USAGE_PEPPER` (chuỗi ngẫu nhiên bí mật ≥32 ký tự, giữ nguyên). Không gửi pepper hoặc ID Sheet cho người khác.
3. Chọn hàm **setupCollector** → **Run** và cấp quyền. Sau đó **Deploy → New deployment → Web app → Execute as Me → Who has access: Anyone → Deploy**. Chuyển cho lead **chỉ URL /exec** để bật trong `usage_ping.js` của app; URL nhận ping là công khai. Nếu Google Workspace không cho phép Anonymous/Anyone, để tính năng tắt.
4. Tạo Apps Script project **khác**, tên **DLH Private Stats**. Dán `apps_script/stats/Code.gs`. Đặt Script Properties `USAGE_SHEET_ID` (cùng Sheet) và `ALERT_EMAIL` (email KTANE). Chọn **installSloAlerts** → **Run** → cấp quyền đọc Sheet, fetch và gửi mail.
5. **Deploy → New deployment → Web app → Execute as Me → Who has access: Only myself**. Mở /exec khi đăng nhập đúng tài khoản; thử cửa sổ ẩn danh và xác nhận không thấy số liệu. Chuyển URL /exec cho lead để cập nhật `config.js`. URL không cấp quyền; **không** đổi quyền thành Anyone. Khi cập nhật mã, dùng **Manage deployments → Edit → New version** để giữ URL.
6. Sau khi lead bật collector, mở app online: app gửi ping ẩn danh mặc định, không cần bật trong hồ sơ. Xác nhận chỉ một thiết bị mới dù tải lại trang. Trong hồ sơ, chọn **Tắt đo lường sử dụng ẩn danh** rồi xác nhận không còn gửi ping, kể cả sau khi tải lại. Kiểm tra **Executions** của hai project nếu dữ liệu hoặc cảnh báo không hoạt động.

Khi đã cấu hình collector, app đo ẩn danh mặc định, tối đa một ping thành công mỗi trình duyệt mỗi ngày giờ VN; có thể tắt trong hồ sơ. Ping không chứa email, hồ sơ, chat, IP trong payload hay mã khôi phục. ID ngẫu nhiên chỉ dùng đo lường và lưu dạng HMAC phía server. Số liệu chỉ gồm trình duyệt online chưa tắt đo lường, không phải số người. Hệ thống xoá bản ghi sau 90 ngày không hoạt động; quay lại sau đó có thể tính là mới. Dữ liệu trình duyệt bị xoá cũng có thể làm tăng số mới. Collector công khai nên không chống được mọi spam; tối đa 60 lượt xử lý/phút theo cache và 10.000 mã trong Sheet; quota, endpoint hoặc lỗi lấy mẫu có thể làm mất số liệu. Không có lượt gọi API đi từ mỗi ping.

Cảnh báo riêng chạy mỗi giờ từ 08:00 đến 22:59 VN; gửi một lần cho mỗi loại/ngày đã quan sát trễ, có thể gửi bù ngày trước, không gửi với trạng thái chưa xác định. Không đảm bảo thời gian giao mail hay vượt quota miễn phí.

## Kiểm tra

```sh
node --test
python3 -m http.server 8080
```

Dùng 1280/1440 và 390px, kiểm tra tiếng Việt/Anh, số bộ quiz, bảng lịch sử và quyền truy cập số liệu. Bản local khác origin không phản ánh đúng dịch vụ Pages; dùng URL đã triển khai để xác nhận dữ liệu live.
