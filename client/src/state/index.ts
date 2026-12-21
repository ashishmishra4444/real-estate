import {
  DEFAULT_SEARCH_COORDINATES,
  DEFAULT_SEARCH_LOCATION,
} from "@/lib/constants";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export interface FiltersState {
  location: string;
  beds: string;
  baths: string;
  propertyType: string;
  amenities: string[];
  availableFrom: string;
  priceRange: [number, number] | [null, null];
  squareFeet: [number, number] | [null, null];
  coordinates: [number, number];
  placeType?: string;
  bbox?: [number, number, number, number];
}

interface InitialStateTypes {
  filters: FiltersState;
  isFiltersFullOpen: boolean;
  viewMode: "grid" | "list";
}

export const initialState: InitialStateTypes = {
  filters: {
    location: DEFAULT_SEARCH_LOCATION,
    beds: "any",
    baths: "any",
    propertyType: "any",
    amenities: [],
    availableFrom: "any",
    priceRange: [null, null],
    squareFeet: [null, null],
    coordinates: DEFAULT_SEARCH_COORDINATES,
  },
  isFiltersFullOpen: false,
  viewMode: "grid",
};

export const globalSlice = createSlice({
  name: "global",
  initialState,
  reducers: {
    setFilters: (state, action: PayloadAction<Partial<FiltersState>>) => {
      state.filters = { ...state.filters, ...action.payload };
    },
    replaceFilters: (state, action: PayloadAction<FiltersState>) => {
      state.filters = action.payload;
    },
    toggleFiltersFullOpen: (state) => {
      state.isFiltersFullOpen = !state.isFiltersFullOpen;
    },
    setFiltersFullOpen: (state, action: PayloadAction<boolean>) => {
      state.isFiltersFullOpen = action.payload;
    },
    setViewMode: (state, action: PayloadAction<"grid" | "list">) => {
      state.viewMode = action.payload;
    },
  },
});

export const {
  setFilters,
  replaceFilters,
  toggleFiltersFullOpen,
  setFiltersFullOpen,
  setViewMode,
} = globalSlice.actions;

export default globalSlice.reducer;
