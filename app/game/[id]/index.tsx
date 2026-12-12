import { useLocalSearchParams } from 'expo-router';

import { GameDetail } from '@/components/game/GameDetail';

export default function GameDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GameDetail id={id} />;
}
