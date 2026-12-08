import { useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppIcon } from '@/components/ui/AppIcon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import type { Friend, GuestPlayer } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { initialOf } from '@/domain/initial';

type ListItem = { type: 'friend'; friend: Friend } | { type: 'guest'; guest: GuestPlayer };
type FriendsSection = { key: 'accepted' | 'pending' | 'guests'; title: string; data: ListItem[] };

export default function FriendsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const friends = useAppStore((state) => state.friends);
  const guests = useAppStore((state) => state.guests);
  const notifications = useAppStore((state) => state.notifications);
  const addFriendRequest = useAppStore((state) => state.addFriendRequest);
  const respondFriendRequest = useAppStore((state) => state.respondFriendRequest);
  const removeFriend = useAppStore((state) => state.removeFriend);
  const [handle, setHandle] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; success: boolean } | null>(null);

  const send = async () => {
    const normalized = handle.trim().replace(/^@/, '').toLowerCase();
    if (normalized.length < 3) return;
    setSending(true);
    setFeedback(null);
    const result = await addFriendRequest(normalized);
    const messages = {
      sent: t('friends.requestSent', { handle: normalized }),
      exists: t('friends.requestExists', { handle: normalized }),
      notFound: t('friends.requestNotFound', { handle: normalized }),
      self: t('friends.requestSelf'),
      network: t('friends.requestNetwork'),
      failed: t('friends.requestFailed'),
    } as const;
    const message = messages[result];
    setFeedback({ message, success: result === 'sent' });
    if (result === 'sent') setHandle('');
    setSending(false);
    AccessibilityInfo.announceForAccessibility(message);
  };

  const confirmRemove = (friend: Friend) => Alert.alert(
    t('friends.removeTitle', { name: friend.displayName }),
    t('friends.removeBody'),
    [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('friends.removeConfirm'), style: 'destructive', onPress: () => removeFriend(friend.uid) },
    ],
  );

  const sections: FriendsSection[] = [
    { key: 'accepted', title: t('friends.accepted'), data: friends.filter((friend) => friend.status === 'accepted').map((friend) => ({ type: 'friend', friend })) },
    { key: 'pending', title: t('friends.pending'), data: friends.filter((friend) => friend.status === 'pending').map((friend) => ({ type: 'friend', friend })) },
    { key: 'guests', title: t('friends.guests'), data: guests.map((guest) => ({ type: 'guest', guest })) },
  ];
  const incomingRequestIds = new Set(notifications.filter((notice) => notice.kind === 'friendRequest' && notice.targetId).map((notice) => notice.targetId));
  // The same normalization as send(): "@ab" is two characters, not enough for a handle.
  const normalizedHandle = handle.trim().replace(/^@/, '').toLowerCase();
  const canSend = !sending && normalizedHandle.length >= 3;

  return (
    <SectionList
        style={{ backgroundColor: theme.colors.background }}
        sections={sections}
        keyExtractor={(item) => item.type === 'friend' ? `friend-${item.friend.uid}` : `guest-${item.guest.id}`}
        ListHeaderComponent={(
          <>
            <View style={[styles.search, { backgroundColor: theme.colors.surface, borderColor: theme.colors.line }]}>
              <AppIcon name="search" size={21} color={theme.colors.textMuted} />
              <TextInput testID="friend-search" accessibilityHint={t('friends.exactHandle')} accessibilityLabel={t('friends.search')} autoCapitalize="none" autoCorrect={false} onChangeText={(value) => { setHandle(value); setFeedback(null); }} onSubmitEditing={() => void send()} placeholder={t('friends.search')} placeholderTextColor={theme.colors.textMuted} returnKeyType="send" style={[styles.searchInput, { color: theme.colors.text }]} value={handle} />
              <Pressable testID="friend-send" accessibilityRole="button" accessibilityLabel={t('friends.addHandle', { handle: handle.trim().replace(/^@/, '') })} disabled={!canSend} onPress={() => void send()} style={styles.send}>{sending ? <ActivityIndicator color={theme.colors.coral} /> : <AppIcon name="send" size={28} color={normalizedHandle.length >= 3 ? theme.colors.coral : theme.colors.textMuted} />}</Pressable>
            </View>
            <Text maxFontSizeMultiplier={1.5} style={[styles.searchHint, { color: theme.colors.textMuted }]}>{t('friends.exactHandle')}</Text>
            {feedback ? <Text maxFontSizeMultiplier={1.5} accessibilityLiveRegion="polite" style={[styles.feedback, { color: feedback.success ? theme.colors.success : theme.colors.error }]}>{feedback.message}</Text> : null}
          </>
        )}
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: theme.colors.background }}>
            <SectionHeader title={section.title} />
            {section.key === 'guests' ? <Text maxFontSizeMultiplier={1.5} style={[styles.help, { color: theme.colors.textMuted }]}>{t('friends.guestHint')}</Text> : null}
          </View>
        )}
        renderItem={({ item }) => {
          if (item.type === 'guest') {
            return (
              <View accessible accessibilityLabel={`${item.guest.displayName}, ${t('friends.guestLabel')}`} style={[styles.personRow, { borderColor: theme.colors.line }]}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: theme.colors.surface }]}><AppIcon name="person" size={20} color={theme.colors.textMuted} /></View>
                <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, styles.personBody, { color: theme.colors.text }]}>{item.guest.displayName}</Text>
                <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={[styles.guestTag, { color: theme.colors.textMuted, borderColor: theme.colors.line }]}>{t('friends.guestLabel')}</Text>
              </View>
            );
          }

          const friend = item.friend;
          return (
            <View style={[styles.personRow, { borderColor: theme.colors.line }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: friend.status === 'accepted' ? theme.colors.atlas : theme.colors.surface }]}><Text maxFontSizeMultiplier={1.15} style={[styles.initial, { color: friend.status === 'accepted' ? theme.colors.teal : theme.colors.textMuted }]}>{initialOf(friend.displayName)}</Text></View>
              <View accessible accessibilityLabel={`${friend.displayName}, @${friend.handle}`} style={styles.personBody}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, { color: theme.colors.text }]}>{friend.displayName}</Text><Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[styles.handle, { color: theme.colors.textMuted }]}>@{friend.handle}</Text></View>
              {friend.status === 'accepted' ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t('friends.remove')} onPress={() => confirmRemove(friend)} style={styles.rowAction}><AppIcon name="personRemove" size={22} color={theme.colors.textMuted} /></Pressable>
              ) : friend.direction === 'incoming' || (friend.requestId !== undefined && incomingRequestIds.has(friend.requestId)) ? (
                <View style={styles.requestActions}>
                  <Pressable testID={`friend-refuse-${friend.uid}`} accessibilityRole="button" accessibilityLabel={t('friends.refuse')} onPress={() => respondFriendRequest(friend.uid, false)} style={styles.rowAction}><AppIcon name="close" size={23} color={theme.colors.textMuted} /></Pressable>
                  <Pressable testID={`friend-accept-${friend.uid}`} accessibilityRole="button" accessibilityLabel={t('friends.accept')} onPress={() => respondFriendRequest(friend.uid, true)} style={styles.rowAction}><AppIcon name="check" size={23} color={theme.colors.sage} /></Pressable>
                </View>
              ) : <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.statusIcon}><AppIcon name="pending" size={22} color={theme.colors.textMuted} /></View>}
            </View>
          );
        }}
        renderSectionFooter={({ section }) => section.data.length === 0 ? (
          <Text maxFontSizeMultiplier={1.5} style={[styles.emptySection, { color: theme.colors.textMuted }]}>
            {t(section.key === 'accepted' ? 'friends.emptyAccepted' : section.key === 'pending' ? 'friends.emptyPending' : 'friends.emptyGuests')}
          </Text>
        ) : null}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 64 },
  search: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingLeft: 14 },
  searchInput: { flex: 1, minHeight: 50, fontSize: 16 },
  send: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  searchHint: { marginTop: 8, fontSize: 12 },
  feedback: { marginTop: 8, fontSize: 13, fontWeight: '600' },
  personRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 17, fontWeight: '800' },
  personBody: { flex: 1, minWidth: 0 },
  personName: { fontSize: 16, fontWeight: '700' },
  handle: { fontSize: 13, marginTop: 4 },
  help: { fontSize: 14, marginBottom: 8 },
  guestTag: { maxWidth: 92, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  requestActions: { flexDirection: 'row' },
  rowAction: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  statusIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  emptySection: { minHeight: 48, paddingVertical: 12, fontSize: 14 },
});
