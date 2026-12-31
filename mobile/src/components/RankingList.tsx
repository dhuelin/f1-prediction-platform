import React from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native'
import { NestedReorderableList, useIsActive, useReorderableDrag, type ReorderableListReorderEvent } from 'react-native-reorderable-list'
import { Icon } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { useT } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { radius, typography } from '@/theme/tokens'

interface Props {
  codes: string[]
  nameOf: (code: string) => string
  /** The team's colour, for the bar beside the driver. */
  colorOf: (code: string) => string
  onMove: (from: number, to: number) => void
  onRemove: (index: number) => void
}

/**
 * The Top 10 being edited: hold a row and drag it to a new
 * place, like reordering in Reminders or a Material list. Screen readers get
 * "Move up", "Move down" and "Remove" as actions on each row instead.
 * Must sit inside a `ScrollViewContainer`.
 */
export default function RankingList({ codes, nameOf, colorOf, onMove, onRemove }: Props) {
  return (
    <NestedReorderableList
      data={codes}
      keyExtractor={code => code}
      scrollEnabled={false}
      shouldUpdateActiveItem
      // The drag starts after the long press that picks the row up, so a plain
      // swipe still scrolls the screen (and pull to refresh works on Android).
      panActivateAfterLongPress={320}
      onReorder={({ from, to }: ReorderableListReorderEvent) => { if (from !== to) onMove(from, to) }}
      renderItem={({ item, index }) => (
        <RankingRow code={item} index={index} count={codes.length} name={nameOf(item)} color={colorOf(item)} onMove={onMove} onRemove={onRemove} />
      )}
    />
  )
}

function RankingRow({ code, index, count, name, color, onMove, onRemove }: {
  code: string; index: number; count: number; name: string; color: string
  onMove: (from: number, to: number) => void; onRemove: (index: number) => void
}) {
  const { colors: c } = useTheme()
  const t = useT()
  const drag = useReorderableDrag()
  const active = useIsActive()

  const actions = [
    ...(index > 0 ? [{ name: 'moveUp', label: t('predict.moveUp', { name }) }] : []),
    ...(index < count - 1 ? [{ name: 'moveDown', label: t('predict.moveDown', { name }) }] : []),
    { name: 'remove', label: t('predict.remove', { name }) },
  ]
  const onAction = (e: AccessibilityActionEvent) => {
    const to = e.nativeEvent.actionName === 'moveUp' ? index - 1 : e.nativeEvent.actionName === 'moveDown' ? index + 1 : null
    if (to !== null) {
      onMove(index, to)
      AccessibilityInfo.announceForAccessibility(t('predict.moved', { name, position: to + 1 }))
    }
    if (e.nativeEvent.actionName === 'remove') {
      onRemove(index)
      AccessibilityInfo.announceForAccessibility(t('predict.removed', { name }))
    }
  }
  // Screen readers reorder with the actions above: a long press from them
  // carries no touch the list could follow, and would leave it stuck.
  const pickUp = async () => {
    if (await AccessibilityInfo.isScreenReaderEnabled()) return
    haptics.tap()
    drag()
  }

  return (
    <Pressable
      onLongPress={() => void pickUp()}
      delayLongPress={250}
      accessible
      accessibilityLabel={t('predict.rankingRow', { position: index + 1, name, code })}
      accessibilityActions={actions}
      onAccessibilityAction={onAction}
      style={[
        styles.row,
        { backgroundColor: active ? c.surface3 : c.surface },
        active && styles.lifted,
      ]}
    >
      <Text maxFontSizeMultiplier={1.2} style={[styles.pos, { color: c.textPrimary }]}>{index + 1}</Text>
      <View style={[styles.teamBar, { backgroundColor: color }]} />
      <Text maxFontSizeMultiplier={1.3} style={[styles.code, { color: c.textSecondary }]}>{code}</Text>
      <Text style={[styles.name, { color: c.textPrimary }]} numberOfLines={1}>{name}</Text>
      <Pressable
        onPress={() => { haptics.select(); onRemove(index) }}
        hitSlop={4}
        importantForAccessibility="no"
        accessibilityElementsHidden
        android_ripple={{ borderless: true, radius: 20 }}
        style={styles.iconBtn}
      >
        <Icon name="x" color={c.textSecondary} size={20} />
      </Pressable>
      {/* The grip shows the row can be held and dragged. */}
      <View importantForAccessibility="no" accessibilityElementsHidden style={styles.iconBtn}>
        <Icon name="grip" color={c.textMuted} size={20} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', borderRadius: radius.md,
    paddingLeft: 12, paddingRight: 4, marginBottom: 6, minHeight: 48, gap: 10,
  },
  lifted: { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  pos: { width: 26, fontFamily: typography.displayBold, fontSize: 22, textAlign: 'center', fontVariant: ['tabular-nums'] },
  code: { width: 40, fontFamily: typography.display, fontSize: 15, letterSpacing: 0.8 },
  name: { flex: 1, fontSize: 15, fontWeight: '500' },
  teamBar: { width: 4, height: 26, borderRadius: 2 },
  iconBtn: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
})
