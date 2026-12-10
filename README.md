# Widget HIMARS

Hai đồ họa trích từ bản xem trước v96 của bài VnExpress ngày 21/7/2022.

| Gói | Nội dung |
| --- | --- |
| [`kham-pha-himars/`](./kham-pha-himars/) | Khám phá M142 HIMARS với năm mục và góc xoay 3D |
| [`ban-va-chay/`](./ban-va-chay/) | Bốn phân cảnh “Bắn và chạy” |

Mỗi gói có cùng cấu trúc và có thể sao chép nguyên thư mục vào máy chủ tĩnh.

```text
<ten-widget>/
├── css/
│   └── widget.css
├── js/
│   ├── controller.mjs
│   ├── himars-scene.mjs
│   ├── markup.mjs
│   ├── scroll-story-layout.mjs
│   └── vendor/
├── images/
└── widget.js
```

## Nhúng vào trang

Đặt thẻ `div` tại vị trí chèn và nạp `widget.js` bằng `type="module"`. Chọn một hoặc cả hai cặp dưới đây. Đổi tiền tố `/widgets/` cho khớp với nơi phục vụ tệp.

```html
<div data-himars-widget="kham-pha-himars"></div>
<script type="module" src="/widgets/kham-pha-himars/widget.js"></script>

<div data-himars-widget="ban-va-chay"></div>
<script type="module" src="/widgets/ban-va-chay/widget.js"></script>
```

Widget tự tải CSS, dùng Shadow DOM để cô lập kiểu và cuộn theo cửa sổ trang. Đặt thẻ `div` trong luồng cuộn chính, tránh vùng chứa có cuộn riêng hoặc cắt tràn để tính năng ghim hoạt động. Máy chủ cần phục vụ `.js` và `.mjs` với MIME JavaScript. Dùng HTTP hoặc HTTPS khi thử.

## Xem thử

Tại thư mục gốc của repo, chạy lệnh dưới đây rồi mở [trang demo](http://127.0.0.1:8770/).

```sh
python3 -m http.server 8770 --bind 127.0.0.1
```

## Tài sản và nguồn

- Mặc định, mỗi gói dựng mô hình 3D minh họa bằng Three.js đi kèm. Khi thiếu WebGL, widget dùng ảnh hoặc SVG dự phòng.
- Nếu có quyền dùng mô hình WARNO tương thích, DEV có thể đặt URL mô hình vào thuộc tính `data-model-url` của thẻ `div`. Dùng URL cùng origin hoặc một máy chủ cho phép CORS. Repo chỉ kèm tài sản của bản minh họa độc lập.
- [Bài gốc VnExpress, 21/7/2022](https://vnexpress.net/phao-phan-luc-my-khien-nga-e-ngai-tren-chien-truong-ukraine-4489791.html) và [ảnh tư liệu của Lục quân Mỹ, 2015](https://www.army.mil/article/153861/nc_guards_griffin_battalion_launches_the_guns).
- Giấy phép Three.js nằm trong `js/vendor/three-LICENSE.txt` của từng gói.
