# daily-learning-heart-admin

Admin dashboard for Daily Learning Heart: app data, sources, runs, SLOs, usage

Trang riêng: <https://ledinhduy281.github.io/daily-learning-heart-admin/>. Trang công khai chỉ có trạng thái kỹ thuật; số liệu sử dụng không xuất hiện trong GitHub Pages, workflow, artifact hay repo. Trang không thay đổi URL, dữ liệu hoặc workflow của app hiện tại.

## Bật trang trạng thái

1. Trong repo **daily-learning-heart-admin** (public), chọn **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Cho phép Actions chạy workflow. Workflow tự kiểm tra, ghi `history.json` lên `main` với quyền `contents: write` rồi triển khai. Nếu bật quy tắc bảo vệ `main`, cần cho phép GitHub Actions cập nhật lịch sử hoặc tách nhánh lưu lịch sử trước khi bật quy tắc.
3. Trong **Actions → Monitor and deploy admin status**, bấm **Run workflow** trên `main`; mở link ở job deploy.

GitHub Actions lấy mẫu nhiều lần giờ VN, bắt đầu 06:47. Bài học phải có trên Pages **trước 07:30**; evidence lấy ngày UTC tương ứng ngày VN và phải có **trước 10:00**. Snapshot đúng ngày nhưng thiếu một nguồn vẫn được tính đúng hạn và hiển thị **thiếu một phần**. Live cũ trong phép đo sau hạn là trễ; không có phép đo hoặc lần đầu thấy dữ liệu mới sau hạn là **chưa xác định**, không suy diễn. Tỷ lệ hiển thị trên số ngày đo được, cạnh độ phủ 30 ngày; không kết luận đạt 95% nếu còn ngày chưa xác định. Lượt cron có thể đến trễ hoặc không chạy; không SLA. So sánh trạng thái trên `main` và Pages, không coi workflow xanh là dữ liệu đã xuất bản.

Các tab Tổng quan, Dữ liệu ứng dụng, Nguồn dữ liệu, GitHub Actions và Mục tiêu vận hành dùng lịch sử quan sát trong 30 ngày. Dữ liệu biểu đồ mới bắt đầu từ khi bật thu thập, không điền lại ngày cũ. Giờ đầu tiên thấy bài là giờ lấy mẫu, không phải giờ xuất bản. Thời lượng workflow tính từ lúc bắt đầu đến khi job cuối kết thúc; thiếu mốc thì không vẽ. Số quiz hợp lệ trong lịch sử dùng hai tệp validator từ Pages với SHA-256 được duyệt trong `collect.mjs`; khi mã validator đổi, xem lại các tệp mới rồi cập nhật mã băm. Nếu chưa khớp, lịch sử vẫn ghi số bộ đã lưu và để trống số hợp lệ. Tab Sử dụng không tải hoặc hiển thị số người dùng công khai.

## KTANE: thiết lập bộ đếm riêng tư với Supabase

1. Đăng nhập [Supabase](https://supabase.com/dashboard/sign-in) bằng **GitHub** và tạo project gói **Free**, vùng **Southeast Asia (Singapore)**. Giữ mật khẩu database riêng.
2. Trong project, mở **SQL Editor → New query**, dán và chạy toàn bộ [`supabase/schema.sql`](supabase/schema.sql). Schema đã cho phép tài khoản chủ sở hữu `ledinhduy1st@gmail.com`; không cần chuyển mật khẩu hay cấp quyền project cho lead.
3. Mở **Authentication → URL Configuration**. Đặt **Site URL** và thêm chính xác URL sau vào **Redirect URLs**: <https://ledinhduy281.github.io/daily-learning-heart-admin/usage.html>. Bật email auth, tắt đăng ký công khai, rồi vào **Authentication → Users → Add user → Create new user** để tạo email trên với **Auto Confirm User**. Nếu giao diện yêu cầu mật khẩu, dùng mật khẩu ngẫu nhiên và giữ riêng.
4. Giữ mẫu email **Magic Link** mặc định; không cần đổi mẫu hoặc thiết lập SMTP riêng nếu `ledinhduy1st@gmail.com` là email thành viên tổ chức Supabase (SMTP mặc định chỉ gửi cho thành viên). Khi đăng nhập, mở liên kết trong cùng trình duyệt và hồ sơ trình duyệt đã yêu cầu liên kết.
5. Gửi cho lead **Project URL** (`https://<project-ref>.supabase.co`) và **Publishable key** (`sb_publishable_…`, hoặc legacy **anon** key) từ màn hình **Connect / Settings → API Keys**. Hai giá trị này công khai theo thiết kế, dùng trong `config.mjs`; gửi khóa qua luồng yêu cầu secret, không dán vào chat. Không gửi `service_role`, secret API key, mật khẩu database hay liên kết đăng nhập. Supabase **personal access token** chỉ có thể cần nếu lead phải chạy schema qua Management API; không cần nếu KTANE tự chạy bước 2.

Trang tĩnh [Số liệu sử dụng](https://ledinhduy281.github.io/daily-learning-heart-admin/usage.html) đăng nhập qua liên kết email dùng một lần (PKCE). Database kiểm tra email chủ sở hữu đã xác nhận trước khi trả tổng hợp; không cấp quyền đọc bản ghi thô cho client, kể cả tài khoản chủ sở hữu. Phiên đăng nhập chỉ lưu trong tab, được làm mới khi hết hạn và xóa khi đăng xuất. Không có số liệu thật đến khi app được nối riêng với RPC `record_ping(browser_id, day)`; repo này không tự động bật ping trong app.

RPC chỉ nhận ID ngẫu nhiên và ngày VN hiện tại, ghi tối đa một hàng cho mỗi trình duyệt/ngày. Không nhận email, hồ sơ, chat hay mã khôi phục. DAU/WAU/MAU đếm trình duyệt riêng biệt trong 1/7/30 ngày, không phải người. Trình duyệt mới được tính theo ngày đầu tiên đã ghi; xóa dữ liệu trình duyệt có thể phát sinh ID mới. Không điền dữ liệu trước ngày có ping đầu tiên. Không có lịch tự xóa dữ liệu trong schema này; RPC ghi là công khai và mã hợp lệ không phải bằng chứng chống spam. Theo dõi dung lượng/quota của project khi bật ghi.

## Email cảnh báo SLO qua GitHub

Workflow tạo một issue công khai cho mỗi loại/ngày đã quan sát trễ (ngày hiện tại hoặc hôm qua theo giờ VN), gán cho chủ repo. Job cảnh báo độc lập với job deploy và không mở issue khi chưa đủ dữ liệu. Bật **Settings → Features → Issues** cho repo và bật email trong [GitHub Notifications](https://github.com/settings/notifications) cho mục **Participating**; GitHub gửi email theo thiết lập của tài khoản, không bảo đảm thời gian giao. Issue chứa trạng thái vận hành công khai, không chứa số liệu sử dụng.

## Kiểm tra

```sh
node --test
python3 -m http.server 8080
```

Dùng 1280/1440 và 390px, kiểm tra tiếng Việt/Anh, số bộ quiz, bảng lịch sử và quyền truy cập số liệu. Bản local khác origin không phản ánh đúng dịch vụ Pages; dùng URL đã triển khai để xác nhận dữ liệu live.

Để kiểm tra schema trong PostgreSQL 16 local, dùng database thử nghiệm trống: `psql -X -f tests/supabase.test.sql`. Fixture tạo hai role và mô phỏng `auth.uid()`; không chạy fixture trên Supabase production.
