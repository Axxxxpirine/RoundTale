import { useRef, useState } from 'react';
import type { GestureResponderEvent, LayoutRectangle, View } from 'react-native';

type Drag = { source: string; target: string | null };

// Page coordinates and measured rectangles share the same axes even when
// the table and the individual seats are rotated independently.
export function useSeatDrag(swap: (from: string, to: string) => void) {
  const cards = useRef(new Map<string, View>());
  const bounds = useRef(new Map<string, LayoutRectangle>());
  const start = useRef({ x: 0, y: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);

  function target({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) {
    for (const [id, box] of bounds.current) {
      if (pageX >= box.x && pageX <= box.x + box.width && pageY >= box.y && pageY <= box.y + box.height) return id;
    }
    return null;
  }

  function handlers(source: string) {
    return {
      onStartShouldSetResponderCapture({ nativeEvent }: GestureResponderEvent) {
        start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
        bounds.current.clear();
        for (const [id, card] of cards.current) {
          card.measureInWindow((x, y, width, height) => bounds.current.set(id, { x, y, width, height }));
        }
        return false;
      },
      onMoveShouldSetResponderCapture({ nativeEvent }: GestureResponderEvent) {
        return Math.hypot(nativeEvent.pageX - start.current.x, nativeEvent.pageY - start.current.y) > 8;
      },
      onResponderGrant() { setDrag({ source, target: null }); },
      onResponderMove(event: GestureResponderEvent) {
        const to = target(event);
        setDrag((current) => current?.target === to ? current : { source, target: to });
      },
      onResponderRelease(event: GestureResponderEvent) {
        const to = target(event);
        setDrag(null);
        if (to && to !== source) swap(source, to);
      },
      onResponderTerminate() { setDrag(null); },
    };
  }

  return { cards: cards.current, handlers, drag };
}
