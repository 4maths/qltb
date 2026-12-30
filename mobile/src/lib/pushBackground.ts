import { loadPush } from './pushDevice';

// Hệ điều hành tự hiện thông báo khi app đang đóng nên ở đây không cần làm gì thêm.
const push = loadPush();
push?.api.setBackgroundMessageHandler(push.messaging, async () => undefined);
