import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HealthConsent } from '@/components/health-consent';
import { ScreenHeader } from '@/components/screen-header';
import { Colors } from '@/constants/theme';
import { answerBackupConsent } from '@/lib/backup';
import { setHealthConsent } from '@/lib/health-consent';
import { goBackOrHome } from '@/lib/navigation';

// 로그인 FRD §5-0 저장 동의. 홈에서 처음 물을 때(ask=1)는 둘 중 하나를 골라야 넘어간다. 내 계정에서 열면 그냥 돌아갈 수 있다.
export default function HealthConsentScreen() {
  const { kind, ask } = useLocalSearchParams<{ kind?: string; ask?: string }>();
  const asking = ask === '1';
  const answer = async (yes: boolean) => {
    if (kind === 'recap') await setHealthConsent('recap', yes ? 'yes' : 'no');
    else await answerBackupConsent(yes);
    goBackOrHome();
  };
  return (
    <SafeAreaView style={styles.safeArea}>
      <Stack.Screen options={{ gestureEnabled: !asking }} />
      <ScreenHeader title="건강 기록 저장" onBack={asking ? null : undefined} />
      <HealthConsent kind={kind === 'recap' ? 'recap' : 'records'} onAnswer={answer} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safeArea: { flex: 1, backgroundColor: Colors.bg } });
