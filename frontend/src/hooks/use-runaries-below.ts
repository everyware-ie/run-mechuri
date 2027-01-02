import { useNavigation } from 'expo-router';
import { useEffect } from 'react';

type State = { key?: string; routes: { name: string; state?: State }[] };

/** 초대 링크로 연 화면. 바로 아래에 깔린 탭 화면을 러너리즈로 옮겨 두어 뒤로 가면 거기다(home-running-tabs §4). */
export function useRunariesBelow() {
  const navigation = useNavigation();
  useEffect(() => {
    const routes = (navigation.getState() as State | undefined)?.routes ?? [];
    const below = routes[routes.length - 2];
    if (below?.name !== '(home)' || !below.state?.key) return;
    navigation.dispatch({ type: 'JUMP_TO', payload: { name: 'runaries' }, target: below.state.key });
  }, [navigation]);
}
