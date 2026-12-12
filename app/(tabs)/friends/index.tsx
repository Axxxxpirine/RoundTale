import { useMemo, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Linking, Pressable, SectionList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { centeredColumn, pageWidths, usePageLayout } from '@/components/ui/layout';
import { AppIcon } from '@/components/ui/AppIcon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SUPPORT_EMAIL, SUPPORT_URL } from '@/config/support';
import type { Friend, GuestPlayer } from '@/domain/types';
import { useAppStore } from '@/store/useAppStore';
import { useTheme } from '@/theme/useTheme';
import { initialOf } from '@/domain/initial';

type BlockedPlayer = Pick<Friend, 'uid' | 'displayName'>;
type ListItem = { type: 'friend'; friend: Friend } | { type: 'guest'; guest: GuestPlayer } | { type: 'blocked'; player: BlockedPlayer };
type FriendsSection = { key: 'accepted' | 'pending' | 'guests' | 'blocked'; title: string; data: ListItem[] };

export default function FriendsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { gutter } = usePageLayout();
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width < 360 || fontScale >= 1.35;
  const friends = useAppStore((state) => state.friends);
  const guests = useAppStore((state) => state.guests);
  const blockedUsers = useAppStore((state) => state.blockedUsers);
  const blockUser = useAppStore((state) => state.blockUser);
  const unblockUser = useAppStore((state) => state.unblockUser);
  const removeGuest = useAppStore((state) => state.removeGuest);
  const addFriendRequest = useAppStore((state) => state.addFriendRequest);
  const respondFriendRequest = useAppStore((state) => state.respondFriendRequest);
  const removeFriend = useAppStore((state) => state.removeFriend);
  const [handle, setHandle] = useState('');
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; success: boolean } | null>(null);

  const normalized = handle.trim().replace(/^@/, '').toLowerCase();
  const validHandle = /^[a-z0-9_]{3,20}$/.test(normalized);
  const canSend = !sending && validHandle;
  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setFeedback(null);
    const result = await addFriendRequest(normalized).catch(() => 'failed' as const);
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

  const perform = async (id: string, action: () => Promise<boolean>) => {
    if (busyId) return;
    setBusyId(id);
    try {
      if (!await action()) Alert.alert(t('friends.title'), t('friends.actionError'));
    } catch {
      Alert.alert(t('friends.title'), t('friends.actionError'));
    } finally {
      setBusyId(null);
    }
  };

  const confirmGuestRemoval = (guest: GuestPlayer) => Alert.alert(
    `${t('friends.removeGuest')} · ${guest.displayName}`, t('friends.removeGuestBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('friends.removeGuest'), style: 'destructive', onPress: () => void perform(guest.id, () => removeGuest(guest.id)) },
    ],
  );

  const nameOf = (player: BlockedPlayer) => player.displayName === player.uid ? t('games.player') : player.displayName;

  const report = (player: Friend | BlockedPlayer) => {
    // Leave the description and sending to the person reporting. Never include an internal UID.
    const label = 'handle' in player && player.handle && player.handle !== player.uid ? `@${player.handle}` : nameOf(player);
    const url = SUPPORT_URL + encodeURIComponent(` · ${t('friends.report')}`) + '&body=' + encodeURIComponent(`${label}\n\n`);
    void Linking.openURL(url).catch(() => Alert.alert(t('friends.report'), t('settings.linkError', { email: SUPPORT_EMAIL })));
  };

  const playerActions = (player: Friend | BlockedPlayer, blocked: boolean) => Alert.alert(
    t('friends.actions', { name: nameOf(player) }), blocked ? undefined : t('friends.blockBody'), [
      { text: t('friends.report'), onPress: () => report(player) },
      blocked
        ? { text: t('friends.unblock'), onPress: () => void perform(player.uid, () => unblockUser(player.uid)) }
        : { text: t('friends.block'), style: 'destructive', onPress: () => void perform(player.uid, () => blockUser(player.uid)) },
      { text: t('common.cancel'), style: 'cancel' },
    ],
  );

  const moreButton = (player: Friend | BlockedPlayer, blocked = false) => (
    <Pressable
      testID={`friend-actions-${player.uid}`}
      accessibilityRole="button"
      accessibilityLabel={t('friends.actions', { name: nameOf(player) })}
      accessibilityState={{ busy: busyId === player.uid, disabled: !!busyId }}
      disabled={!!busyId}
      onPress={() => playerActions(player, blocked)}
      style={styles.rowAction}
    >
      {busyId === player.uid ? <ActivityIndicator color={theme.colors.textMuted} /> : <AppIcon name="more" size={23} color={theme.colors.text} />}
    </Pressable>
  );

  const sections = useMemo(() => {
    const blocked = new Set(blockedUsers.map((player) => player.uid));
    const visible = friends.filter((friend) => !blocked.has(friend.uid));
    const groups: FriendsSection[] = [
      { key: 'accepted', title: t('friends.accepted'), data: visible.filter((friend) => friend.status === 'accepted').map((friend) => ({ type: 'friend', friend })) },
      { key: 'pending', title: t('friends.pending'), data: visible.filter((friend) => friend.status === 'pending').map((friend) => ({ type: 'friend', friend })) },
      { key: 'guests', title: t('friends.guests'), data: guests.map((guest) => ({ type: 'guest', guest })) },
    ];
    if (blockedUsers.length) groups.push({ key: 'blocked', title: t('friends.blocked'), data: blockedUsers.map((player) => ({ type: 'blocked', player })) });
    return groups;
  }, [friends, guests, blockedUsers, t]);

  return (
    <SectionList
        style={{ backgroundColor: theme.colors.background }}
        sections={sections}
        keyExtractor={(item) => item.type === 'friend' ? `friend-${item.friend.uid}` : item.type === 'blocked' ? `blocked-${item.player.uid}` : `guest-${item.guest.id}`}
        ListHeaderComponent={(
          <>
            <View style={[styles.search, { backgroundColor: theme.colors.surface, borderColor: theme.colors.lineStrong }]}>
              <AppIcon name="search" size={21} color={theme.colors.textMuted} />
              <TextInput testID="friend-search" editable={!sending} accessibilityHint={t('friends.exactHandle')} accessibilityLabel={t('friends.search')} autoCapitalize="none" autoCorrect={false} onChangeText={(value) => { setHandle(value); setFeedback(null); }} onSubmitEditing={() => void send()} placeholder={t('friends.search')} placeholderTextColor={theme.colors.textMuted} returnKeyType="send" style={[styles.searchInput, { color: theme.colors.text }]} value={handle} />
              <Pressable testID="friend-send" accessibilityRole="button" accessibilityLabel={normalized ? t('friends.addHandle', { handle: normalized }) : t('friends.add')} accessibilityState={{ disabled: !canSend, busy: sending }} disabled={!canSend} onPress={() => void send()} style={styles.send}>{sending ? <ActivityIndicator color={theme.colors.coral} /> : <AppIcon name="send" size={28} color={canSend ? theme.colors.coral : theme.colors.textMuted} />}</Pressable>
            </View>
            <Text maxFontSizeMultiplier={1.5} style={[styles.searchHint, { color: theme.colors.textMuted }]}>{t('friends.exactHandle')}</Text>
            {normalized && !/^[a-z0-9_]{1,20}$/.test(normalized) ? <Text style={[styles.feedback, { color: theme.colors.error }]}>{t('auth.handleError')}</Text> : null}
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
          if (item.type === 'blocked') {
            return (
              <View style={[styles.personRow, { borderColor: theme.colors.line }]}>
                <Text maxFontSizeMultiplier={1.5} style={[styles.personName, styles.personBody, { color: theme.colors.text }]}>{nameOf(item.player)}</Text>
                {moreButton(item.player, true)}
              </View>
            );
          }
          if (item.type === 'guest') {
            return (
              <View style={[styles.personRow, { borderColor: theme.colors.line }]}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: theme.colors.surface }]}><AppIcon name="person" size={20} color={theme.colors.textMuted} /></View>
                <Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, styles.personBody, { color: theme.colors.text }]}>{item.guest.displayName}</Text>
                <Pressable
                  testID={`guest-remove-${item.guest.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('friends.removeGuest')}, ${item.guest.displayName}`}
                  accessibilityState={{ busy: busyId === item.guest.id, disabled: !!busyId }}
                  disabled={!!busyId}
                  onPress={() => confirmGuestRemoval(item.guest)}
                  style={styles.rowAction}
                >
                  {busyId === item.guest.id ? <ActivityIndicator color={theme.colors.textMuted} /> : <AppIcon name="trash" size={20} color={theme.colors.textMuted} />}
                </Pressable>
              </View>
            );
          }

          const friend = { ...item.friend, displayName: nameOf(item.friend) };
          const handleLabel = !friend.handle || friend.handle === friend.uid ? '' : '@' + friend.handle;
          const incoming = friend.status === 'pending' && friend.direction === 'incoming';
          return (
            <View style={[styles.personRow, styles.wrap, { borderColor: theme.colors.line }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: friend.status === 'accepted' ? theme.colors.atlas : theme.colors.surface }]}><Text maxFontSizeMultiplier={1.15} style={[styles.initial, { color: friend.status === 'accepted' ? theme.colors.teal : theme.colors.textMuted }]}>{initialOf(friend.displayName)}</Text></View>
              <View accessible accessibilityLabel={[friend.displayName, handleLabel].filter(Boolean).join(', ')} style={styles.personBody}><Text maxFontSizeMultiplier={1.5} numberOfLines={2} style={[styles.personName, { color: theme.colors.text }]}>{friend.displayName}</Text>{handleLabel ? <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={[styles.handle, { color: theme.colors.textMuted }]}>{handleLabel}</Text> : null}</View>
              <View style={[styles.requestActions, (stackActions || (incoming && width < 400)) && styles.stackedActions]}>
                {friend.status === 'accepted' ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={t('friends.remove')} accessibilityHint={friend.displayName} disabled={busyId === friend.uid} onPress={() => confirmRemove(friend)} style={styles.rowAction}><AppIcon name="personRemove" size={22} color={theme.colors.textMuted} /></Pressable>
                ) : incoming ? (
                  <>
                    <Pressable testID={`friend-refuse-${friend.uid}`} accessibilityRole="button" accessibilityLabel={`${t('friends.refuse')}, ${friend.displayName}`} disabled={busyId === friend.uid} onPress={() => respondFriendRequest(friend.uid, false)} style={styles.rowAction}><AppIcon name="close" size={23} color={theme.colors.textMuted} /></Pressable>
                    <Pressable testID={`friend-accept-${friend.uid}`} accessibilityRole="button" accessibilityLabel={`${t('friends.accept')}, ${friend.displayName}`} disabled={busyId === friend.uid} onPress={() => respondFriendRequest(friend.uid, true)} style={styles.rowAction}><AppIcon name="check" size={23} color={theme.colors.sage} /></Pressable>
                  </>
                ) : <View accessible accessibilityLabel={t('friends.pending')} style={styles.statusIcon}><AppIcon name="pending" size={22} color={theme.colors.textMuted} /></View>}
                {(friend.status === 'accepted' || friend.requestId) && moreButton(friend)}
              </View>
            </View>
          );
        }}
        renderSectionFooter={({ section }) => section.data.length === 0 ? (
          <Text maxFontSizeMultiplier={1.5} style={[styles.emptySection, { color: theme.colors.textMuted }]}>
            {t(section.key === 'accepted' ? 'friends.emptyAccepted' : section.key === 'pending' ? 'friends.emptyPending' : 'friends.emptyGuests')}
          </Text>
        ) : null}
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />
  );
}

const styles = StyleSheet.create({
  content: { ...centeredColumn(pageWidths.reading), paddingTop: 12, paddingBottom: 64 },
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
  wrap: { flexWrap: 'wrap', rowGap: 0 },
  stackedActions: { width: '100%', justifyContent: 'flex-end' },
  requestActions: { flexDirection: 'row' },
  rowAction: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  statusIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  emptySection: { minHeight: 48, paddingVertical: 12, fontSize: 14 },
});
