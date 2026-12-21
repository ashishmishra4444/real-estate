import { FiltersState, setFilters, setViewMode, toggleFiltersFullOpen } from "@/state";
import { useAppDispatch, useAppSelector } from "@/state/redux";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { debounce } from "lodash";
import { buildSearchQueryParams, cn, formatPriceValue, geocodeLocation, LocationSuggestion, searchLocations } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Filter, Grid, List, Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { PropertyTypeIcons } from "@/lib/constants";

const MIN_PRICE_OPTIONS = [5000, 10000, 15000, 20000, 30000, 50000, 75000, 100000];
const MAX_PRICE_OPTIONS = [10000, 15000, 20000, 30000, 50000, 75000, 100000, 150000];

const FiltersBar = () => {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useAppSelector((state) => state.global.filters);
  const isFiltersFullOpen = useAppSelector(
    (state) => state.global.isFiltersFullOpen
  );
  const viewMode = useAppSelector((state) => state.global.viewMode);

  const [searchInput, setSearchInput] = useState(filters.location);

  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    setSearchInput(filters.location);
  }, [filters.location]);

  const fetchSuggestions = useMemo(
    () =>
      debounce(async (value: string) => {
        if (value.trim().length < 2) {
          setSuggestions([]);
          return;
        }
        const results = await searchLocations(value);
        setSuggestions(results);
      }, 250),
    []
  );

  const applyLocation = (place: LocationSuggestion) => {
    const newFilters: FiltersState = {
      ...filters,
      location: place.name,
      coordinates: place.coordinates,
      placeType: place.placeType,
      bbox: undefined,
    };
    setSearchInput(place.name);
    setSuggestions([]);
    setShowSuggestions(false);
    dispatch(setFilters(newFilters));
    updateURL(newFilters);
  };


  const updateURL = useMemo(
    () =>
      debounce((newFilters: FiltersState) => {
        const updatedSearchParams = buildSearchQueryParams(newFilters);
        router.push(`${pathname}?${updatedSearchParams.toString()}`);
      }, 300),
    [pathname, router]
  );

  const handleFilterChange = (
    key: string,
    value: any,
    isMin: boolean | null
  ) => {
    let newValue: any;

    if (key === "priceRange" || key === "squareFeet") {
      const currentArrayRange = [...filters[key]];
      if (isMin !== null) {
        const index = isMin ? 0 : 1;
        currentArrayRange[index] = value === "any" ? null : Number(value);
      }
      newValue = currentArrayRange;
    } else if (key === "coordinates") {
      newValue = value === "any" ? [0, 0] : value.map(Number);
    } else {
      newValue = value === "any" ? "any" : value;
    }

    const newFilters = { ...filters, [key]: newValue };
    dispatch(setFilters(newFilters));
    updateURL(newFilters);
  };

  const handleLocationSearch = async () => {
    const place = suggestions[0] || (await geocodeLocation(searchInput));
    if (place) applyLocation(place);
  };

  return (
    <div className="flex justify-between items-start w-full py-4 gap-3 shrink-0 min-w-0">
      {/* Filters */}
      <div className="flex flex-1 flex-wrap items-center gap-2 xl:gap-4 p-1 min-w-0">
        {/* All Filters */}
        <Button
          variant="outline"
          className={cn(
            "gap-2 rounded-xl border-primary-400 hover:bg-primary-500 hover:text-primary-100 cursor-pointer",
            isFiltersFullOpen && "bg-primary-700 text-primary-100"
          )}
          onClick={() => dispatch(toggleFiltersFullOpen())}
        >
          <Filter className="w-4 h-4" />
          <span>All Filters</span>
        </Button>

        {/* Search Location */}
        <div className="relative flex items-center">
          <Input
            placeholder="Search city or state"
            value={searchInput}
            onChange={(e) => {
              const value = e.target.value;
              setSearchInput(value);
              setShowSuggestions(true);
              void fetchSuggestions(value);
            }}
            onFocus={() => {
              if (suggestions.length > 0) setShowSuggestions(true);
            }}
            onBlur={() => {
              setTimeout(() => setShowSuggestions(false), 150);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                void handleLocationSearch();
              }
            }}
            className="w-44 rounded-l-xl rounded-r-none border-primary-400 border-r-0"
          />
          <Button
            type="button"
            onClick={() => {
              void handleLocationSearch();
            }}
            aria-label="Search location"
            className={`rounded-r-xl rounded-l-none border-l-none border-primary-400 shadow-none 
              border hover:bg-primary-700 hover:text-primary-50 cursor-pointer`}
          >
            <Search className="w-4 h-4" />
          </Button>
          {showSuggestions && suggestions.length > 0 && (
            <ul className="absolute left-0 top-full mt-1 w-72 bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseDown={() => applyLocation(item)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">{item.placeName}</span>
                    <span className="text-[11px] uppercase text-gray-400 shrink-0">
                      {item.placeType === "region" ? "State" : item.placeType}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Price Range */}
        <div className="flex gap-1">
          {/* Minimum Price Selector */}
          <Select
            value={filters.priceRange[0]?.toString() || "any"}
            onValueChange={(value) =>
              handleFilterChange("priceRange", value, true)
            }
          >
            <SelectTrigger className="w-fit rounded-xl border-primary-400 cursor-pointer">
              <SelectValue>
                {formatPriceValue(filters.priceRange[0], true)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-white" position="popper" sideOffset={4}>
              <SelectItem className="cursor-pointer" value="any">Any Min Price</SelectItem>
              {MIN_PRICE_OPTIONS.map((price) => (
                <SelectItem className="cursor-pointer" key={price} value={price.toString()}>
                  {formatPriceValue(price, true)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Maximum Price Selector */}
          <Select
            value={filters.priceRange[1]?.toString() || "any"}
            onValueChange={(value) =>
              handleFilterChange("priceRange", value, false)
            }
          >
            <SelectTrigger className="w-fit rounded-xl border-primary-400 cursor-pointer">
              <SelectValue>
                {formatPriceValue(filters.priceRange[1], false)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-white" position="popper" sideOffset={4}>
              <SelectItem className="cursor-pointer" value="any">Any Max Price</SelectItem>
              {MAX_PRICE_OPTIONS.map((price) => (
                <SelectItem className="cursor-pointer" key={price} value={price.toString()}>
                  {formatPriceValue(price, false)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Beds and Baths */}
        <div className="flex gap-1">
          {/* Beds */}
          <Select
            value={filters.beds}
            onValueChange={(value) => handleFilterChange("beds", value, null)}
          >
            <SelectTrigger className="w-fit rounded-xl border-primary-400 cursor-pointer">
              <SelectValue placeholder="Beds" />
            </SelectTrigger>
            <SelectContent className="bg-white" position="popper" sideOffset={4}>
              <SelectItem className="cursor-pointer" value="any">Any Beds</SelectItem>
              <SelectItem className="cursor-pointer" value="1">1+ bed</SelectItem>
              <SelectItem className="cursor-pointer" value="2">2+ beds</SelectItem>
              <SelectItem className="cursor-pointer" value="3">3+ beds</SelectItem>
              <SelectItem className="cursor-pointer" value="4">4+ beds</SelectItem>
            </SelectContent>
          </Select>

          {/* Baths */}
          <Select
            value={filters.baths}
            onValueChange={(value) => handleFilterChange("baths", value, null)}
          >
            <SelectTrigger className="w-fit rounded-xl border-primary-400 cursor-pointer">
              <SelectValue placeholder="Baths" />
            </SelectTrigger>
            <SelectContent className="bg-white" position="popper" sideOffset={4}>
              <SelectItem className="cursor-pointer" value="any">Any Baths</SelectItem>
              <SelectItem className="cursor-pointer" value="1">1+ bath</SelectItem>
              <SelectItem className="cursor-pointer" value="2">2+ baths</SelectItem>
              <SelectItem className="cursor-pointer" value="3">3+ baths</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Property Type */}
        <Select
          value={filters.propertyType || "any"}
          onValueChange={(value) =>
            handleFilterChange("propertyType", value, null)
          }
        >
          <SelectTrigger className="w-fit rounded-xl border-primary-400 cursor-pointer">
            <SelectValue placeholder="Home Type" />
          </SelectTrigger>
          <SelectContent className="bg-white" position="popper" sideOffset={4}>
            <SelectItem className="cursor-pointer" value="any">Any Property Type</SelectItem>
            {Object.entries(PropertyTypeIcons).map(([type, Icon]) => (
              <SelectItem className="cursor-pointer" key={type} value={type}>
                <div className="flex items-center">
                  <Icon className="w-4 h-4 mr-2" />
                  <span>{type}</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* View Mode */}
      <div className="flex items-center gap-2 p-1 shrink-0">
        <div className="flex border rounded-xl">
          <Button
            variant="ghost"
            className={cn(
              "px-3 py-1 rounded-none rounded-l-xl hover:bg-primary-600 hover:text-primary-50 cursor-pointer",
              viewMode === "list" ? "bg-primary-700 text-primary-50" : ""
            )}
            onClick={() => dispatch(setViewMode("list"))}
          >
            <List className="w-5 h-5" />
          </Button>
          <Button
            variant="ghost"
            className={cn(
              "px-3 py-1 rounded-none rounded-r-xl hover:bg-primary-600 hover:text-primary-50 cursor-pointer",
              viewMode === "grid" ? "bg-primary-700 text-primary-50" : ""
            )}
            onClick={() => dispatch(setViewMode("grid"))}
          >
            <Grid className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default FiltersBar;