import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { MESSAGES } from './messages';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 2000;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export type PhotoResult =
  | { kind: 'picked'; uri: string }
  | { kind: 'canceled' }
  | { kind: 'noPermission' }
  | { kind: 'failed'; message: string };

/** Ảnh quá 5 MB hoặc không phải JPG, PNG, WEBP (ví dụ HEIC của iPhone) được thu nhỏ và đổi sang JPG. */
async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  if (ACCEPTED_TYPES.includes(asset.mimeType ?? '') && new File(asset.uri).size <= MAX_BYTES) return asset.uri;

  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE) {
    context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  if (new File(saved.uri).size > MAX_BYTES) throw new Error('Ảnh vẫn quá lớn sau khi nén');
  return saved.uri;
}

export async function pickPhoto(source: 'camera' | 'library'): Promise<PhotoResult> {
  try {
    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { kind: 'noPermission' };
    const launch = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const result = await launch({ mediaTypes: ['images'], quality: 1 });
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return { kind: 'canceled' };
    return { kind: 'picked', uri: await prepare(asset) };
  } catch {
    return { kind: 'failed', message: MESSAGES.imageInvalid };
  }
}

/** Tệp để gửi lên máy chủ. fetch của Expo nhận trực tiếp File, không nhận dạng { uri } của React Native. */
export const photoFile = (uri: string): Blob => new File(uri) as unknown as Blob;
