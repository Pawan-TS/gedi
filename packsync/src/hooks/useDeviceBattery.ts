import * as Battery from 'expo-battery';
import { useEffect, useState } from 'react';

export function useDeviceBattery(): number | null {
  const [batteryPercent, setBatteryPercent] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;

    void Battery.getBatteryLevelAsync()
      .then((level) => {
        if (mounted && level >= 0) {
          setBatteryPercent(Math.round(level * 100));
        }
      })
      .catch(() => {
        // Simulators or unsupported hardware may return -1 or reject
      });

    const sub = Battery.addBatteryLevelListener(({ batteryLevel }) => {
      if (batteryLevel >= 0) {
        setBatteryPercent(Math.round(batteryLevel * 100));
      }
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return batteryPercent;
}
