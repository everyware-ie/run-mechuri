import AsyncStorage from '@react-native-async-storage/async-storage';

// 로그인 FRD §5-0 저장 동의, 리캡 FRD §8. 러닝 기록을 서버에 보내기 전에 받은 답을 기기에 둔다.
// 측정한 러닝과 리캡에 쓴 건강 앱 달리기를 한 번에 묻는다.

const KEY = 'healthConsent';

/** 아직 답하지 않았거나 읽지 못하면 null. 'yes'가 아니면 올리지 않는다 */
export async function getHealthConsent(): Promise<'yes' | 'no' | null> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    return saved === 'yes' || saved === 'no' ? saved : null;
  } catch {
    return null;
  }
}

export const setHealthConsent = (answer: 'yes' | 'no') => AsyncStorage.setItem(KEY, answer);

/** 새로 로그인하면 지운다. 같은 아이폰에서 다른 사람이 로그인할 수 있다 */
export const clearHealthConsent = () => AsyncStorage.removeItem(KEY);
