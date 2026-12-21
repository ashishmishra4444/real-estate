"use client";

import { useAppDispatch, useAppSelector } from "@/state/redux";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import React, { useEffect } from "react";
import { buildSearchQueryParams, cleanParams } from "@/lib/utils";
import {
  FiltersState,
  initialState,
  replaceFilters,
  toggleFiltersFullOpen,
} from "@/state";
import { X } from "lucide-react";
import FiltersBar from "./FiltersBar";
import FiltersFull from "./FiltersFull";
import Map from "./Map";
import Listings from "./Listings";

const SearchPage = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useAppDispatch();

  const isFiltersFullOpen = useAppSelector(
    (state) => state.global.isFiltersFullOpen
  );

  useEffect(() => {
    const initialFilters = Array.from(searchParams.entries()).reduce(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (acc: Record<string, any>, [key, value]) => {
        if (key === "priceRange" || key === "squareFeet") {
          acc[key] = value.split(",").map((v) => (v === "" ? null : Number(v)));
        } else if (key === "coordinates" || key === "bbox") {
          acc[key] = value.split(",").map(Number);
        } else if (key === "amenities") {
          acc[key] = value ? value.split(",") : [];
        } else {
          acc[key] = value === "any" ? "any" : value;
        }

        return acc;
      },
      {}
    );

    const cleanedFilters = cleanParams(initialFilters);
    const hasBbox = Boolean(cleanedFilters.bbox);
    delete cleanedFilters.bbox;

    const nextFilters: FiltersState = {
      ...initialState.filters,
      ...cleanedFilters,
      placeType: cleanedFilters.placeType || "place",
      bbox: undefined,
    };

    const isAreaSearch =
      nextFilters.placeType === "region" || nextFilters.placeType === "country";

    dispatch(replaceFilters(nextFilters));

    const needsUrlSync =
      !cleanedFilters.location ||
      hasBbox ||
      (!isAreaSearch && searchParams.has("placeType")) ||
      (isAreaSearch && searchParams.has("coordinates"));

    if (needsUrlSync) {
      const canonicalParams = buildSearchQueryParams(nextFilters);
      router.replace(`${pathname}?${canonicalParams.toString()}`);
    }
  }, [searchParams, pathname, router, dispatch]);

  return (
    <div
      className="w-full h-full mx-auto px-5 flex flex-col overflow-hidden"
    >
      <FiltersBar />
      <div className="relative flex flex-1 min-h-0 overflow-hidden gap-3 mb-5">
        {/* Click-away backdrop */}
        <div
          onClick={() => dispatch(toggleFiltersFullOpen())}
          aria-hidden="true"
          className={`absolute inset-0 z-20 bg-black/15 rounded-xl transition-opacity duration-300 ${isFiltersFullOpen
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none"
            }`}
        />

        {/* Slide-over Filters Drawer (overlays the map so WebGL never resizes or flashes) */}
        <div
          aria-hidden={!isFiltersFullOpen}
          inert={!isFiltersFullOpen}
          className={`absolute inset-y-0 left-0 z-30 w-[340px] max-w-[90vw] bg-white rounded-xl border border-gray-200 shadow-xl flex flex-col overflow-hidden transition-transform duration-300 ease-in-out ${isFiltersFullOpen
              ? "translate-x-0"
              : "-translate-x-[calc(100%+1rem)] pointer-events-none"
            }`}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 shrink-0">
            <h3 className="font-semibold text-base text-primary-800">Filters</h3>
            <button
              type="button"
              onClick={() => dispatch(toggleFiltersFullOpen())}
              aria-label="Close filters"
              className="p-1.5 rounded-lg text-gray-500 hover:text-primary-900 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <FiltersFull />
          </div>
        </div>

        <Map />

        <div className="basis-4/12 min-w-[300px] overflow-y-auto">
          <Listings />
        </div>
      </div>
    </div>
  );
};

export default SearchPage;