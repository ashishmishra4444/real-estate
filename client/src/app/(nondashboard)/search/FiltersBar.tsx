import { FiltersState, setFilters, setViewMode, toggleFiltersFullOpen } from "@/state";
import { useAppDispatch, useAppSelector } from "@/state/redux";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { debounce } from "lodash";
import { cleanParams, cn, formatPriceValue, geocodeLocation } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Filter, Grid, List, Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { PropertyTypeIcons } from "@/lib/constants";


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

  useEffect(() => {
    setSearchInput(filters.location);
  }, [filters.location]);


  const updateURL = useMemo(
    () =>
      debounce((newFilters: FiltersState) => {
        const cleanFilters = cleanParams(newFilters);
        const updatedSearchParams = new URLSearchParams();

        Object.entries(cleanFilters).forEach(([key, value]) => {
          updatedSearchParams.set(
            key,
            Array.isArray(value) ? value.join(",") : value.toString()
          );
        });

        router.push(`${pathname}?${updatedSearchParams.toString()}`);
      }, 300),
    [pathname, router]
  )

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
    try {
      const coords = await geocodeLocation(searchInput);
      if (coords) {
        const newFilters: FiltersState = {
          ...filters,
          location: searchInput,
          coordinates: coords,
        };
        dispatch(setFilters(newFilters));
        updateURL(newFilters);
      }
    } catch (err) {
      console.error("Error search location: ", err);
    }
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
        <div className="flex items-center">
          <Input
            placeholder="Search location"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                void handleLocationSearch();
              }
            }}
            className="w-40 rounded-l-xl rounded-r-none border-primary-400 border-r-0"
          />
          <Button
            type="button"
            onClick={() => {
              void handleLocationSearch();
            }}
            className={`rounded-r-xl rounded-l-none border-l-none border-primary-400 shadow-none 
              border hover:bg-primary-700 hover:text-primary-50 cursor-pointer`}
          >
            <Search className="w-4 h-4" />
          </Button>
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
              {[500, 1000, 1500, 2000, 3000, 5000, 10000].map((price) => (
                <SelectItem className="cursor-pointer" key={price} value={price.toString()}>
                  ${price / 1000}k+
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
              {[1000, 2000, 3000, 5000, 10000].map((price) => (
                <SelectItem className="cursor-pointer" key={price} value={price.toString()}>
                  &lt;${price / 1000}k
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