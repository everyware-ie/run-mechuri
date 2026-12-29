import AsyncStorage from '@react-native-async-storage/async-storage';

// 로그인 FRD §5-0 저장 동의, 리캡 FRD §8. 건강 기록을 서버에 보내기 전에 받은 답을 기기에 둔다.
// 측정한 러닝(records)과 리캡에 쓴 건강 앱 달리기(recap)는 저장하는 것과 쓰는 곳이 달라서 따로 묻는다.

export type HealthConsentKind = 'records' | 'recap';
export type HealthConsentAnswer = 'yes' | 'no';

const key = (kind: HealthConsentKind) => `healthConsent.${kind}`;

/** 아직 답하지 않았거나 읽지 못하면 null. 'yes'가 아니면 올리지 않는다 */
export async function getHealthConsent(kind: HealthConsentKind): Promise<HealthConsentAnswer | null> {
  try {
    const saved = await AsyncStorage.getItem(key(kind));
    return saved === 'yes' || saved === 'no' ? saved : null;
  } catch {
    return null;
  }
}

export const setHealthConsent = (kind: HealthConsentKind, answer: HealthConsentAnswer) => AsyncStorage.setItem(key(kind), answer);

/** 새로 로그인하면 지운다. 같은 아이폰에서 다른 사람이 로그인할 수 있다 */
export const clearHealthConsent = () => AsyncStorage.multiRemove([key('records'), key('recap')]);
