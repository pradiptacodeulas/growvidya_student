import React from "react";
import {
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";

export interface FilterChipOption {
  key: string;
  label: string;
}

export interface FilterRowConfig {
  key: string;
  options: FilterChipOption[];
  selectedKey: string;
  onSelect: (key: string) => void;
  variant?: "solid" | "outline";
  trailingAction?: {
    label: string;
    onPress: () => void;
    icon?: keyof typeof Ionicons.glyphMap;
  };
}

export interface SearchFilterBarProps {
  searchQuery: string;
  onChangeSearch: (text: string) => void;
  placeholder?: string;
  showSearch?: boolean;
  filterRows?: FilterRowConfig[];
  /** Horizontal inset for the search input and chip rows (default 16; pass 0 when inside a padded ScrollView). */
  horizontalPadding?: number;
  containerStyle?: StyleProp<ViewStyle>;
}

export function SearchFilterBar({
  searchQuery,
  onChangeSearch,
  placeholder = "Search...",
  showSearch = true,
  filterRows,
  horizontalPadding = 16,
  containerStyle,
}: SearchFilterBarProps) {
  const { colors } = useTheme();

  const visibleRows = (filterRows || []).filter((row) => row.options.length > 0);
  if (!showSearch && visibleRows.length === 0) {
    return null;
  }

  return (
    <View style={containerStyle}>
      {showSearch && (
        <View style={[styles.searchSection, { paddingHorizontal: horizontalPadding }]}>
          <View
            style={[
              styles.searchInputWrapper,
              { backgroundColor: colors.cardBg, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.textPrimary }]}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={onChangeSearch}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => onChangeSearch("")}
                hitSlop={8}
                accessibilityLabel="Clear search"
              >
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {visibleRows.map((row) => {
        const isOutline = row.variant === "outline";
        return (
          <View key={row.key} style={isOutline ? styles.outlineRowWrapper : styles.solidRowWrapper}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[
                styles.filterScrollContent,
                { paddingHorizontal: horizontalPadding },
              ]}
            >
              {row.options.map((opt) => {
                const isActive = row.selectedKey === opt.key;
                if (isOutline) {
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.outlineChip,
                        {
                          backgroundColor: isActive ? colors.primaryLight : "transparent",
                          borderColor: isActive ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => row.onSelect(opt.key)}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[
                          styles.outlineChipText,
                          { color: isActive ? colors.primary : colors.textSecondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                }

                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.solidChip,
                      {
                        backgroundColor: isActive ? colors.primary : colors.surfaceSubtle,
                        borderColor: isActive ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => row.onSelect(opt.key)}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.solidChipText,
                        { color: isActive ? "#FFFFFF" : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {row.trailingAction && (
                <TouchableOpacity
                  style={[styles.clearFilterBtn, { borderColor: "#EF4444" }]}
                  onPress={row.trailingAction.onPress}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={row.trailingAction.icon || "close"}
                    size={13}
                    color="#EF4444"
                  />
                  <Text style={styles.clearFilterText}>{row.trailingAction.label}</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  searchSection: {
    paddingTop: 10,
    paddingBottom: 6,
  },
  searchInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  solidRowWrapper: {
    paddingTop: 4,
    paddingBottom: 4,
  },
  outlineRowWrapper: {
    paddingTop: 4,
    paddingBottom: 6,
  },
  filterScrollContent: {
    gap: 8,
    alignItems: "center",
  },
  solidChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  solidChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  outlineChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  outlineChipText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  clearFilterBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    gap: 3,
  },
  clearFilterText: {
    color: "#EF4444",
    fontSize: 11.5,
    fontWeight: "700",
  },
});

export default SearchFilterBar;
