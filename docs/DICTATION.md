# Nhập tin nhắn bằng giọng nói

Ứng dụng dùng whisper.cpp trên máy để chuyển lời nói thành bản nháp. Bạn có thể sửa nội dung rồi bấm **Gửi**.

## Thiết lập trên Windows

1. Tải bản Windows x64 b5907 của whisper.cpp (đã kiểm thử với chế độ xuất văn bản ra stdout) và giải nén cả thư mục để các thư viện đi kèm nằm cạnh `whisper-cli.exe`. [Bản phát hành của whisper.cpp](https://github.com/ggml-org/whisper.cpp/releases/tag/b5907)
2. Tải một model GGML tương thích, ví dụ `ggml-base.bin`. Với tiếng Việt hoặc chế độ tự nhận biết ngôn ngữ, chọn model đa ngôn ngữ. Các model có `.en` trong tên dành cho tiếng Anh. [Danh sách model và hướng dẫn của whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/master/models)
3. Mở **Chat → Cài đặt → Nhập bằng giọng nói**. Chọn `whisper-cli.exe` và tệp model `.bin` trên máy qua hai nút chọn tệp. Chọn **Tiếng Việt**, **Tiếng Anh** hoặc **Tự nhận biết**.

## Thu âm

Bấm **Thu âm** trong ô soạn tin. Khi thu, bấm **Chép lời** để kết thúc sớm hoặc **Huỷ bản thu** để bỏ. Mỗi lượt thu tối đa 60 giây. Khi ứng dụng đang chép lời, bạn vẫn có thể huỷ.

Lần đầu sử dụng, Windows có thể yêu cầu quyền micro. Nếu bị từ chối, kiểm tra **Cài đặt Windows → Quyền riêng tư và bảo mật → Micrô** và quyền truy cập cho ứng dụng trên máy tính.

Âm thanh được chuyển thành WAV PCM mono 16 kHz trong bộ nhớ rồi gửi qua đầu vào chuẩn của whisper.cpp. Ứng dụng không tạo tệp âm thanh hay bản chép lời trên đĩa. Sau khi bạn gửi bản nháp, tuỳ chọn lưu hội thoại áp dụng như với tin nhắn gõ tay. [Mã xử lý âm thanh từ đầu vào chuẩn của whisper.cpp](https://github.com/ggml-org/whisper.cpp/blob/master/examples/common-whisper.cpp)

Nếu nhận dạng hết thời gian chờ, thử một bản thu ngắn hơn hoặc model nhỏ hơn. Nếu ứng dụng báo lỗi khởi chạy, kiểm tra đường dẫn, các DLL đi kèm và định dạng model trong cài đặt.
