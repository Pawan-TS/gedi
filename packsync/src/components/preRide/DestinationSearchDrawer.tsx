import { MapPin, Search, X } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PLACES_CONFIG, THEME } from '@/config/constants';
import { getPlacesProvider } from '@/services/places';
import type { PlacePrediction, SavedDestination } from '@/types/places';

interface DestinationSearchDrawerProps {
  visible: boolean;
  biasCoordinate: { latitude: number; longitude: number } | null;
  currentDestination: SavedDestination | null;
  onSelectDestination: (destination: SavedDestination) => void;
  onClearDestination: () => void;
  onClose: () => void;
}

export function DestinationSearchDrawer({
  visible,
  biasCoordinate,
  currentDestination,
  onSelectDestination,
  onClearDestination,
  onClose,
}: DestinationSearchDrawerProps) {
  const placesProvider = useMemo(() => getPlacesProvider(), []);

  const [query, setQuery] = useState('');
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (visible) {
      placesProvider.beginSession();
      return () => {
        abortRef.current?.abort();
        placesProvider.endSession();
      };
    }
    return undefined;
  }, [visible, placesProvider]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < PLACES_CONFIG.minQueryLength) {
      return;
    }

    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorMessage(null);

      void placesProvider
        .autocomplete(trimmed, {
          ...(biasCoordinate ? { biasCoordinate } : {}),
          signal: controller.signal,
        })
        .then((results) => {
          if (!controller.signal.aborted) {
            setPredictions(results);
          }
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            return;
          }
          const msg =
            err instanceof Error ? err.message : 'Unable to search destinations right now.';
          setErrorMessage(msg);
          setPredictions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, PLACES_CONFIG.debounceMs);

    return () => {
      clearTimeout(timer);
    };
  }, [visible, query, biasCoordinate, placesProvider]);

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    if (nextQuery.trim().length < PLACES_CONFIG.minQueryLength) {
      abortRef.current?.abort();
      setPredictions([]);
      setLoading(false);
      setErrorMessage(null);
    }
  };

  const handleClose = () => {
    abortRef.current?.abort();
    placesProvider.endSession();
    setQuery('');
    setPredictions([]);
    setLoading(false);
    setSelectingId(null);
    setErrorMessage(null);
    onClose();
  };

  const handleSelectPrediction = async (prediction: PlacePrediction) => {
    if (selectingId) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSelectingId(prediction.placeId);
    setErrorMessage(null);

    try {
      const details = await placesProvider.getPlaceDetails(prediction.placeId, controller.signal);
      onSelectDestination({
        placeId: details.placeId,
        name: details.name,
        formattedAddress: details.formattedAddress,
        latitude: details.latitude,
        longitude: details.longitude,
      });
      handleClose();
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Could not fetch place coordinates.';
        setErrorMessage(msg);
      }
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={styles.eyebrow} allowFontScaling maxFontSizeMultiplier={1.2}>
                PRE-RIDE SETUP
              </Text>
              <Text style={styles.title} allowFontScaling maxFontSizeMultiplier={1.25}>
                Set Meetup / Destination
              </Text>
            </View>
            <Pressable
              onPress={handleClose}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Close destination search"
            >
              <X size={26} color={THEME.textPrimary} strokeWidth={2.5} />
            </Pressable>
          </View>

          <View style={styles.searchBar}>
            <Search size={22} color={THEME.textSecondary} strokeWidth={2.2} />
            <TextInput
              value={query}
              onChangeText={handleQueryChange}
              placeholder="Search dhaba, fuel station, highway town..."
              placeholderTextColor={THEME.ghost}
              style={styles.input}
              autoFocus
              autoCorrect={false}
              returnKeyType="search"
              selectionColor={THEME.ok}
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => handleQueryChange('')}
                style={styles.clearInputBtn}
                accessibilityRole="button"
                accessibilityLabel="Clear search query"
              >
                <X size={20} color={THEME.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {currentDestination ? (
            <View style={styles.activeBanner}>
              <View style={styles.activeBannerBody}>
                <Text style={styles.activeLabel} allowFontScaling maxFontSizeMultiplier={1.2}>
                  CURRENT PIN
                </Text>
                <Text
                  style={styles.activeName}
                  numberOfLines={1}
                  allowFontScaling
                  maxFontSizeMultiplier={1.25}
                >
                  {currentDestination.name}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  onClearDestination();
                  handleClose();
                }}
                style={({ pressed }) => [styles.clearPinBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Clear destination pin"
              >
                <Text style={styles.clearPinText} allowFontScaling maxFontSizeMultiplier={1.2}>
                  Clear Pin
                </Text>
              </Pressable>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText} allowFontScaling maxFontSizeMultiplier={1.3}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={THEME.ok} />
              <Text style={styles.loadingText} allowFontScaling maxFontSizeMultiplier={1.25}>
                Searching places across India...
              </Text>
            </View>
          ) : null}

          <FlatList
            data={predictions}
            keyExtractor={(item) => item.placeId}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListEmptyComponent={
              !loading && query.trim().length >= PLACES_CONFIG.minQueryLength && !errorMessage ? (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyText} allowFontScaling maxFontSizeMultiplier={1.25}>
                    No matching landmarks found. Try a highway number, dhaba, or nearby town.
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => {
              const isSelecting = selectingId === item.placeId;
              return (
                <Pressable
                  onPress={() => void handleSelectPrediction(item)}
                  disabled={selectingId !== null}
                  style={({ pressed }) => [styles.resultRow, pressed && styles.resultRowPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${item.primaryText}`}
                >
                  <View style={styles.pinIconWrap}>
                    {isSelecting ? (
                      <ActivityIndicator size="small" color={THEME.ok} />
                    ) : (
                      <MapPin size={22} color={THEME.ok} strokeWidth={2.2} />
                    )}
                  </View>
                  <View style={styles.resultBody}>
                    <Text
                      style={styles.resultPrimary}
                      numberOfLines={1}
                      allowFontScaling
                      maxFontSizeMultiplier={1.25}
                    >
                      {item.primaryText}
                    </Text>
                    {item.secondaryText ? (
                      <Text
                        style={styles.resultSecondary}
                        numberOfLines={1}
                        allowFontScaling
                        maxFontSizeMultiplier={1.25}
                      >
                        {item.secondaryText}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            }}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    color: THEME.ok,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  title: {
    color: THEME.textPrimary,
    fontSize: 22,
    fontWeight: '800',
  },
  closeButton: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: THEME.surfaceElevated,
    borderWidth: 1.5,
    borderColor: THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    paddingHorizontal: 14,
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    gap: 10,
  },
  input: {
    flex: 1,
    color: THEME.textPrimary,
    fontSize: 17,
    fontWeight: '600',
    paddingVertical: 12,
  },
  clearInputBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: THEME.surfaceElevated,
    borderWidth: 1.5,
    borderColor: THEME.ok,
    gap: 12,
  },
  activeBannerBody: {
    flex: 1,
    gap: 2,
  },
  activeLabel: {
    color: THEME.ok,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  activeName: {
    color: THEME.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  clearPinBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 59, 48, 0.16)',
    borderWidth: 1,
    borderColor: THEME.alert,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearPinText: {
    color: THEME.alert,
    fontSize: 14,
    fontWeight: '700',
  },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 59, 48, 0.14)',
    borderWidth: 1.5,
    borderColor: THEME.alert,
  },
  errorText: {
    color: THEME.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  loadingText: {
    color: THEME.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  separator: {
    height: 12,
  },
  resultRow: {
    minHeight: 68, // >= 64dp glove-friendly row target
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
  },
  resultRowPressed: {
    backgroundColor: THEME.surfaceElevated,
    borderColor: THEME.ok,
  },
  pinIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 255, 136, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultBody: {
    flex: 1,
    gap: 3,
  },
  resultPrimary: {
    color: THEME.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  resultSecondary: {
    color: THEME.textSecondary,
    fontSize: 14,
  },
  emptyState: {
    paddingTop: 32,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  emptyText: {
    color: THEME.textSecondary,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
});
