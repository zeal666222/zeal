import { useCallback, useState, type KeyboardEvent } from "react";

export function useCapsLock() {
  const [capsLockOn, setCapsLockOn] = useState(false);
  const onKeyEvent = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(event.getModifierState("CapsLock"));
  }, []);
  const clearCapsLock = useCallback(() => setCapsLockOn(false), []);

  return { capsLockOn, onKeyEvent, clearCapsLock };
}
