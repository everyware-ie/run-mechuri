import type { BackupState } from '@/lib/backup';
import type { PermissionItem } from '@/lib/tracking-permissions';

// 로그인 FRD §2-1 내 정보 화면의 문구

/** `오늘 9시 12분`, `12월 23일 14시 3분`, 해가 다르면 `2026년 12월 23일 14시 3분` */
export function formatBackupTime(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const time = `${d.getHours()}시 ${d.getMinutes()}분`;
  if (d.toDateString() === now.toDateString()) return `오늘 ${time}`;
  const day = `${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`;
  return d.getFullYear() === now.getFullYear() ? day : `${d.getFullYear()}년 ${day}`;
}

/** `계정에 저장` 아래 한 줄. 위에서부터 먼저 맞는 것을 쓴다. */
export function backupLine(saving: boolean, { progress, remaining, lastBackupAt }: Pick<BackupState, 'progress' | 'remaining' | 'lastBackupAt'>, now = new Date()): string {
  if (!saving) return '이미 저장한 기록은 탈퇴하면 지워져요';
  if (progress) return `백업 중 ${progress.done}/${progress.total}`;
  if (remaining > 0) return `기록 ${remaining}건은 인터넷에 연결되면 백업해요`;
  return lastBackupAt ? `${formatBackupTime(lastBackupAt, now)}에 백업함` : '아직 백업한 기록이 없어요';
}

// 건강 데이터는 허용했는지 앱이 알 수 없고, 갤러리는 허용이 필요 없어 세지 않는다
const COUNTED = ['위치', '동작 및 피트니스', '카메라', '사진 저장'];
const ON = ['허용됨', '정확한 위치 허용', '기기 미지원'];
const OFF = ['OS 설정 확인', '대략적인 위치'];
/** `권한` 줄의 오른쪽 글. 아직 묻지 않았거나 확인하지 못한 것만 남았으면 비워 둔다. */
export function permissionLine(items: PermissionItem[]): string {
  const counted = items.filter((item) => COUNTED.includes(item.title));
  if (counted.some((item) => OFF.includes(item.status))) return '꺼진 것 있음';
  return counted.length === COUNTED.length && counted.every((item) => ON.includes(item.status)) ? '모두 허용' : '';
}
