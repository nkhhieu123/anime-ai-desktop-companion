# Bộ nhớ và cá nhân hoá

Trong cửa sổ chat, mở **Cài đặt → Cá nhân hoá**.

## Bộ nhớ cá nhân

Bật **Bộ nhớ cá nhân** rồi nhập một ghi chú và bấm **Lưu ghi chú**. Có thể thêm tối đa 32 ghi chú, mỗi ghi chú tối đa 300 ký tự. Ghi chú nằm trong cơ sở dữ liệu SQLite cục bộ, độc lập với lịch sử hội thoại. Người dùng tạo hoặc sửa từng ghi chú.

Để model sử dụng ghi chú, bật **Gửi ghi chú gần đây của tôi kèm câu hỏi cho model trên máy**. Mỗi yêu cầu chứa tối đa 2.000 ký tự từ các ghi chú mới nhất, dưới vai trò người dùng. Tắt bộ nhớ sẽ tạm dừng thêm, sửa và chia sẻ ghi chú. Các ghi chú đã lưu vẫn có thể xem, xuất hoặc xoá. **Xuất ghi chú** mở hộp chọn nơi lưu tệp JSON văn bản thuần. **Xoá mọi ghi chú** cần bấm xác nhận lần hai.

## Khởi động cùng Windows

Bật **Mở ứng dụng khi tôi đăng nhập Windows** để thêm ứng dụng vào mục khởi động của tài khoản hiện tại. Tắt tuỳ chọn để gỡ mục này. Ứng dụng đọc trạng thái từ Windows và chỉ thay đổi khi bạn chọn.

## Gói nhân vật

Tạo một thư mục với ảnh PNG và tệp `manifest.json`. Ví dụ dưới đây sử dụng hai ảnh.

```json
{
  "version": 1,
  "name": "Mai",
  "idle": "mai.png",
  "speaking": "mai-speaking.png"
}
```

**Chọn manifest nhân vật…** rồi chọn tệp JSON. Ảnh `idle` bắt buộc. Ảnh `speaking` là tuỳ chọn và xuất hiện khi trợ lý đang đọc. Đặt các ảnh cùng thư mục với manifest. Dùng tên tệp ASCII gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang. Giới hạn mỗi PNG là 2 MiB và 1024 × 1024 pixel. Manifest tối đa 4 KiB. Ứng dụng lưu một bản sao của ảnh trong SQLite nên bạn có thể di chuyển thư mục nguồn sau khi nhập. **Dùng lại nhân vật mặc định** xoá gói đã chọn. Model và giọng đọc được chọn ở các mục Ollama và giọng nói cùng màn hình cài đặt.
