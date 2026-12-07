# Daily Learning Heart Admin

Owner-only dashboard for [Daily Learning Heart](https://ledinhduy281.github.io/daily-learning-heart/). It tracks lessons, evidence sources, GitHub Actions, publication service-level objectives (SLOs), and anonymous browser usage. The [admin site](https://ledinhduy281.github.io/daily-learning-heart-admin/) is separate from the learning app.

[Tiếng Việt](#tiếng-việt) · [Security](SECURITY.md) · [MIT license](LICENSE)

## Architecture and data sources

- **GitHub Pages** serves a static sign-in and dashboard shell. All tabs, including Usage and Raw data, require owner authorization. Sign in with a six-digit email code or use the magic link. `usage.html` is the link callback and an entry point to Usage.
- **GitHub Actions** reads the learning app's public lesson and quiz bundles, its evidence pipeline snapshot (PubMed, ClinicalTrials.gov, openFDA), and public Actions run metadata. The collector compares the repository's `main` data with published Pages data. Quiz validity is checked against reviewed validator code pinned by SHA-256; if the hashes no longer match, the stored count is shown without a valid count.
- **Supabase** stores the rolling status snapshot and usage data. The monitor's server credential writes the status snapshot. Row-level security (RLS) and an owner check using a confirmed Auth email on the allowlist protect status reads. Raw pings and aggregates are available only to the owner through separate RPCs; direct client reads of the pings table are still denied.

The published build contains no status snapshot, usage totals, or server credential. Previously published history may still be visible in Git history or old deployments. The upstream app data and GitHub run metadata are already public. New SLO misses are shown in the private dashboard, not published as issues or signaled by failing the public workflow. GitHub can still notify subscribers of actual workflow failures.

## Service-level objectives

| Signal | Deadline (Vietnam time, UTC+7) | Target |
| --- | --- | --- |
| Today's lesson on Pages | Before 07:30 | 95% over 30 days |
| Expected evidence snapshot on Pages | Before 10:00 | 95% over 30 days |

Sampling starts at 06:47 Vietnam time; scheduled runs can be late or skipped. A same-day evidence snapshot with some unavailable sources counts as on time but is shown as partial. Stale data observed after the deadline counts as a miss. If no observation establishes the outcome (for example, the first observation of a current lesson is after the deadline), the day is unknown. The dashboard displays measured-day success and 30-day coverage separately; it cannot declare the target met while observations are missing. The first-seen time is an observation, not an actual publish time. This is not an SLA.

## Usage and privacy

If the learning app is connected separately, the public `record_ping(browser_id, day)` RPC accepts a random browser ID and the current Vietnam date. It records at most one row per browser ID and day, with a server timestamp. It does not collect accounts, names, chat messages, patient data, settings, recovery IDs, or API keys. The app's usage setting controls whether the browser sends a ping. This repository does not enable collection in the learning app.

DAU, WAU and MAU count distinct browsers over 1, 7 and 30 days, not people. A browser is new on its first recorded day and returning when it pings on a later day; clearing local browser data may generate a new ID. There is no automatic raw-ping retention job. The public ingestion RPC validates inputs and deduplicates retries; it is not a bot or abuse filter.

## Raw data and SQL

After signing in, open **Raw data** to browse `admin_history`, `usage_pings`, `lesson_votes`, `feedback_reports`, and `usage_events` (50 rows per page, newest first) and download the current page as CSV or JSON. The SQL console accepts one read-only `SELECT` on these tables with CTEs, joins, subqueries, `GROUP BY`, window functions, and `ORDER BY`/`LIMIT`. It shows the first 1,000 rows and flags truncated results. Use distinct aliases for computed columns where needed.

Only allowlisted aggregate, window, date, JSON, text and numeric functions and `generate_series` are enabled. Casts and typed literals must use unqualified built-in scalar types (smallint, int/integer, bigint, numeric/decimal, real, double precision, text, varchar, boolean, date, time, timestamp, timestamptz, interval, json, jsonb, uuid) or their array types. Comments and single-quoted strings are supported; quoted identifiers, Unicode escape syntax, dollar quotes, and extra statements are not. Built-in casts may expose metadata such as a type's name; the restricted reader cannot read data rows outside the five listed tables or read settings via SQL functions. Use the Supabase SQL Editor for broader administrative SQL.

```sql
WITH daily AS (
  SELECT day, count(*) AS pings FROM usage_pings GROUP BY day
)
SELECT day, pings, rank() OVER (ORDER BY pings DESC) AS activity_rank
FROM daily ORDER BY day DESC;
```

Downloads contain private data; keep them out of public issues and PRs.

PostgREST runs the `STABLE` read RPCs in read-only transactions, including when called with POST. PostgreSQL does not allow a function to set its own transaction to read-only. The SQL RPC declares a 5-second statement timeout; PostgREST applies it at request level when its default timeout-hoisting behavior is enabled. A direct PostgreSQL call uses the caller's statement deadline. The browser stops waiting after 12 seconds.

## Supabase setup and deployment

### Feedback and behavior rollout

On an existing v2 deployment, use Supabase SQL Editor to run the full [`supabase/feedback-events.sql`](supabase/feedback-events.sql), then rerun the updated [`supabase/admin-query-v2.sql`](supabase/admin-query-v2.sql) to enable schema-qualified queries on the new tables. Run both before deploying the admin and learning app updates. On a new project, finish initial SQL setup in step 1 first, then follow the same order. No new secret is needed.

**Feedback** shows current reactions and 30 days of added or changed votes (removals are not charted). The separate inbox can be filtered by category and status. **Behavior** shows 30 Vietnam days; the quiz funnel counts unique browser–lesson pairs with ordered events, not individual quiz runs. Language and theme shares use recorded switches, not installed preferences. Views are lesson opens, not read completions. No past local-only feedback can be recovered from this integration.

Each browser ID is allowed up to 80 vote operations, five reports, and 300 event rows per Vietnam day. Batches are capped at 20 events. A browser can choose a new ID, so these quotas are not bot protection. Anonymous callers have no read privileges. Reports may contain user-entered text; handle feedback exports privately. Raw rows are retained until deleted by an operator.

1. Sign in to [Supabase](https://supabase.com/dashboard/sign-in) with GitHub and create a project (Free, Singapore, for this deployment). In **SQL Editor → New query**, run [`supabase/schema.sql`](supabase/schema.sql), [`supabase/admin-history.sql`](supabase/admin-history.sql), [`supabase/admin-query.sql`](supabase/admin-query.sql), then [`supabase/admin-query-v2.sql`](supabase/admin-query-v2.sql). For an existing Raw data deployment, run only `supabase/admin-query-v2.sql` before publishing; no new secret is needed. The owner must have a confirmed Auth account with an allowlisted email.
2. In **Authentication → URL Configuration**, set **Site URL** and add the exact **Redirect URL**: `https://ledinhduy281.github.io/daily-learning-heart-admin/usage.html`. Enable the email provider, disable public sign-ups, and create the allowlisted user with **Auto Confirm User** in **Authentication → Users** if it does not already exist. Set up [email code delivery](#email-code-delivery) below.
3. In [`config.mjs`](config.mjs), set the **Project URL** and **Publishable key** (or legacy `anon` key) from Supabase. These browser values are public by design. Never put a secret API key, `service_role` key, database password, or personal access token in this file or in a PR.
4. In the Supabase project, go to **Settings → API Keys → Legacy anon, service_role API keys** and copy the **service_role** key. In the GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret**, name it `SUPABASE_SERVICE_ROLE_KEY`, and paste the key as its value. The collector also accepts a Supabase `sb_secret_…` key under the same secret name. Do not share either key in chat or issue comments. Apply the SQL and add the secret **before** merging the private-admin change.
5. In **GitHub Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Run **Actions → Monitor and deploy admin status → Run workflow** on `main`. The first run with empty status storage imports the last publicly tracked history from Git, then records a new snapshot. No later run writes status to Git. The workflow fails before publishing if the monitor cannot authenticate or persist status.
6. Verify the deployed admin URL in a fresh browser: only sign-in should be visible. Sign in as the owner with a code and check that the dashboard and Usage tab load. Sign out and request a separate email to test its link in the browser profile that requested it. Confirm the public `/daily-learning-heart-admin/history.json` URL returns 404.

### Email code delivery

1. For a single-recipient Resend test without your own domain, sign up to Resend using the same email address as the allowlisted Supabase owner. Resend's [test sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), `onboarding@resend.dev`, can only send to the address associated with the Resend account. This is test-only; [Resend's Supabase SMTP setup](https://resend.com/docs/send-with-supabase-smtp) lists a verified sending domain for regular use.
2. Create a **Sending access** [Resend API key](https://resend.com/api-keys). In [Supabase → Authentication → SMTP Settings](https://supabase.com/dashboard/project/_/auth/smtp), enable custom SMTP and set the sender to `onboarding@resend.dev` for the self-test (or an address on your verified domain), sender name to `Daily Learning Heart Admin`, host to `smtp.resend.com`, port to `465`, username to `resend`, and password to the Resend API key. Keep the minimum interval at 60 seconds and disable link tracking if enabled. Save without copying the key into this repo or chat.
3. In **Authentication → Sign In / Providers → Email**, set **Email OTP Length** to **6**. In [Authentication → Emails → Magic link or OTP](https://supabase.com/dashboard/project/_/auth/templates/magic-link-or-otp), save a template that includes both the code and the fallback link:

   ```html
   <p>Mã đăng nhập / Sign-in code: <strong>{{ .Token }}</strong></p>
   <p><a href="{{ .ConfirmationURL }}">Đăng nhập bằng liên kết / Sign in with a link</a></p>
   ```

   Use the latest email. The code and link are two ways to use the same one-time credential. Open the link in the browser profile that requested it. If the Resend test sender is rejected, check the provider's delivery log before replacing the working mail setup. Supabase's default mailer also supports template previews/testing but only delivers to project-team addresses and is heavily rate-limited.

## Local development and checks

For every UI change, start with the matching component in the [main app](https://ledinhduy281.github.io/daily-learning-heart/). Reuse its classes, tokens, typography and spacing instead of inventing variants. Before shipping, compare screenshots side by side at 390, 1280 and 1440px in VI/EN and light/dark; use a mocked owner session for private views.

Use Node.js 22 and Python 3. Stage the same static files as Pages in a preview directory outside the repo. Without an allowlisted local callback and a development Supabase project (or a mock), the preview cannot complete real sign-in. Do not use the production service key for local UI tests.

```sh
node --test
preview=$(mktemp -d)
cp index.html style.css config.mjs monitor.mjs dashboard.mjs charts.mjs usage-client.mjs "$preview/"
cp index.html "$preview/usage.html"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$preview"
```

To verify database permissions and idempotency, create an **empty disposable PostgreSQL 16 database** as a local superuser and run `psql -X -d <test_db> -f tests/feedback-events.test.sql`. This also runs the existing SQL console tests. The fixture creates Supabase-style roles and Auth users. **Never run it against production.**

## Tiếng Việt

[Trang quản trị](https://ledinhduy281.github.io/daily-learning-heart-admin/) tách riêng khỏi [ứng dụng học](https://ledinhduy281.github.io/daily-learning-heart/). GitHub Pages chỉ phục vụ giao diện; mọi tab yêu cầu đăng nhập bằng mã email 6 chữ số hoặc liên kết dự phòng. Chỉ tài khoản có email đã xác nhận trong danh sách cho phép mới đọc được dữ liệu.

- **Nguồn và kiến trúc:** GitHub Actions so sánh dữ liệu bài học, quiz và evidence trên nhánh `main` với dữ liệu đã xuất bản; theo dõi PubMed, ClinicalTrials.gov, openFDA và các lượt chạy Actions. Monitor lưu trạng thái 30 ngày vào Supabase, không ghi trở lại repo. Dữ liệu đã công khai trước đây có thể vẫn nằm trong lịch sử Git hoặc bản deploy cũ. Không tạo issue công khai khi trễ SLO.
- **SLO:** Bài học trước **07:30**, evidence trước **10:00** giờ Việt Nam; mục tiêu **95% trong 30 ngày**. Snapshot đúng ngày nhưng thiếu nguồn vẫn tính đúng hạn và được đánh dấu thiếu một phần. Ngày chưa đủ phép đo không tính là 0 và chưa thể kết luận đạt mục tiêu. Giờ quan sát không phải giờ deploy, và đây không phải SLA.
- **Riêng tư:** Khi app được kết nối riêng, mỗi trình duyệt có thể ghi một ping mỗi ngày, chỉ gồm ID ngẫu nhiên, ngày Việt Nam và giờ ghi phía máy chủ. Không thu email, hồ sơ, chat, dữ liệu bệnh nhân hay mã khôi phục trong ping. DAU/WAU/MAU đếm trình duyệt trong 1/7/30 ngày, không phải số người. Chỉ chủ tài khoản có thể xem ping thô qua RPC.
- **Dữ liệu thô:** Chọn bảng trạng thái hoặc ping, xem 50 dòng/trang và tải CSV/JSON. SQL hỗ trợ một lệnh `SELECT` trên hai bảng này, có CTE, JOIN, GROUP BY, hàm cửa sổ và truy vấn con. Tối đa 1.000 dòng; hàm và kiểu dữ liệu phải nằm trong danh sách cho phép. Nếu đã triển khai tab này, chạy `supabase/admin-query-v2.sql` trong SQL Editor trước khi cập nhật giao diện; không cần thêm secret.
- **Thiết lập:** Chạy `supabase/schema.sql` cho project mới rồi chạy `supabase/admin-history.sql`. Tắt đăng ký công khai, cho phép chuyển hướng chính xác tới `usage.html` và cấu hình [SMTP và mẫu email](#email-code-delivery) với cả mã và liên kết dự phòng. Chỉ đưa URL và Publishable key vào `config.mjs`. Lấy khóa **service_role** trong **Supabase → Settings → API Keys → Legacy anon, service_role API keys**, rồi lưu vào **GitHub → Settings → Secrets and variables → Actions → New repository secret** với tên `SUPABASE_SERVICE_ROLE_KEY`. Không gửi khóa này qua chat. Chạy workflow **Monitor and deploy admin status** sau khi merge và bật Pages nguồn GitHub Actions.
- **Phát triển:** Dùng Node.js 22, chạy `node --test`; dùng lệnh preview ở phần tiếng Anh. Fixture PostgreSQL chỉ chạy trên database thử nghiệm trống. Xem [hướng dẫn báo lỗi bảo mật](SECURITY.md) và [giấy phép MIT](LICENSE).
