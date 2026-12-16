/** Proof photos: compressed on the phone, with time, GPS and author (the server adds the author). */
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { newId } from './data';
import type { SqliteStore } from './sync/sqlite';

type Purpose = 'progress' | 'weather_stoppage' | 'issue' | 'incident' | 'delivery' | 'snag' | 'other';

async function position() {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return {};
  // Last known first: instant and works without a fix; a fresh fix only if there is none.
  const p = (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  return p ? { lat: p.coords.latitude, lng: p.coords.longitude, ...(p.coords.accuracy ? { gpsAccuracyM: Math.round(p.coords.accuracy) } : {}) } : {};
}

/** Takes a photo and queues it. Camera only (no gallery), so the time and place are when it was taken. */
export async function capturePhoto(store: SqliteStore, ref: { siteId: string; logId?: string; refId?: string; activityId?: string; purpose: Purpose }): Promise<string | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const shot = await ImagePicker.launchCameraAsync({ quality: 0.7, exif: false });
  const asset = shot.canceled ? null : shot.assets[0];
  if (!asset) return null;
  const takenAt = new Date().toISOString();
  const [small, where] = await Promise.all([
    ImageManipulator.manipulateAsync(asset.uri, [{ resize: { width: 1600 } }], { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG }),
    position(),
  ]);
  // Keep our own copy: the camera cache can be cleared before the photo is sent.
  const id = newId();
  const uri = `${FileSystem.documentDirectory ?? ''}photo-${id}.jpg`;
  await FileSystem.moveAsync({ from: small.uri, to: uri });
  const info = await FileSystem.getInfoAsync(uri);
  const bytes = info.exists ? info.size : 1;
  await store.savePhoto({
    id, uri, step: 'register', attempts: 0, nextAt: 0, error: null, upload: null,
    meta: { id, siteId: ref.siteId, ...(ref.logId ? { logId: ref.logId } : {}), ...(ref.refId ? { refId: ref.refId } : {}), ...(ref.activityId ? { activityId: ref.activityId } : {}), purpose: ref.purpose, takenAt, mime: 'image/jpeg', bytes, ...where },
  });
  return id;
}
