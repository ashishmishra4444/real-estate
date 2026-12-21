import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { AmenityIcons, PropertyTypeIcons } from '@/lib/constants';
import { buildSearchQueryParams, cn, formatCurrency, formatEnumString, geocodeLocation } from '@/lib/utils';
import { FiltersState, initialState, replaceFilters, setFilters, setFiltersFullOpen } from '@/state';
import { useAppDispatch, useAppSelector } from '@/state/redux';
import { debounce } from 'lodash';
import { Search } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react'

const MAX_MONTHLY_RENT = 150000;

const FiltersFull = () => {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useAppSelector((state) => state.global.filters);
  const [localFilters, setLocalFilters] = useState<FiltersState>(filters);
  const [geocodedLocation, setGeocodedLocation] = useState(filters.location);

  useEffect(() => {
    setLocalFilters(filters);
    setGeocodedLocation(filters.location);
  }, [filters]);

  const updateURL = useMemo(
    () =>
      debounce((newFilters: FiltersState) => {
        const updatedSearchParams = buildSearchQueryParams(newFilters);
        router.push(`${pathname}?${updatedSearchParams.toString()}`);
      }, 300),
    [pathname, router]
  )

  const handleSubmit = async () => {
    try {
      let filtersToApply = localFilters;

      if (
        localFilters.location.trim() &&
        localFilters.location.trim().toLowerCase() !==
          geocodedLocation.trim().toLowerCase()
      ) {
        const place = await geocodeLocation(localFilters.location);
        if (place) {
          filtersToApply = {
            ...localFilters,
            location: place.name,
            coordinates: place.coordinates,
            placeType: place.placeType,
            bbox: undefined,
          };
          setLocalFilters(filtersToApply);
          setGeocodedLocation(place.name);
        }
      }

      dispatch(setFilters(filtersToApply));
      updateURL(filtersToApply);
      dispatch(setFiltersFullOpen(false));
    } catch (err) {
      console.error("Error applying filters: ", err);
    }
  };

  const handleReset = () => {
    setLocalFilters(initialState.filters);
    setGeocodedLocation(initialState.filters.location);
    dispatch(replaceFilters(initialState.filters));
    updateURL(initialState.filters);
  };

  const handleAmenityChange = (amenity: AmenityEnum) => {
    setLocalFilters((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(amenity)
        ? prev.amenities.filter((a) => a !== amenity)
        : [...prev.amenities, amenity],
    }));
  };

  const handleLocationSearch = async () => {
    try {
      const place = await geocodeLocation(localFilters.location);
      if (place) {
        setLocalFilters((prev) => ({
          ...prev,
          location: place.name,
          coordinates: place.coordinates,
          placeType: place.placeType,
          bbox: undefined,
        }));
        setGeocodedLocation(place.name);
      }
    } catch (err) {
      console.error("Error search location: ", err);
    }
  };

  return (
    <div className="bg-white px-4 pt-4 h-full overflow-auto pb-8">
      <div className="flex flex-col space-y-6">
        {/* Location */}
        <div>
          <h4 className="font-bold mb-2">Location</h4>
          <div className="flex items-center">
            <Input
              placeholder="Enter location"
              value={localFilters.location}
              onChange={(e) =>
                setLocalFilters((prev) => ({
                  ...prev,
                  location: e.target.value,
                }))
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleLocationSearch();
                }
              }}
              className="rounded-l-xl rounded-r-none border-r-0"
            />
            <Button
              type="button"
              onClick={() => {
                void handleLocationSearch();
              }}
              aria-label="Search location"
              className="rounded-r-xl rounded-l-none border-l-0 border-black shadow-none border hover:bg-primary-700 hover:text-primary-50 cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Property Type */}
        <div>
          <h4 className="font-bold mb-2">Property Type</h4>
          <div className="grid grid-cols-2 gap-4">
            {Object.entries(PropertyTypeIcons).map(([type, Icon]) => (
              <button
                type='button'
                key={type}
                className={cn(
                  "flex flex-col items-center justify-center p-4 border rounded-xl cursor-pointer",
                  localFilters.propertyType === type
                    ? "border-black"
                    : "border-gray-200"
                )}
                onClick={() =>
                  setLocalFilters((prev) => ({
                    ...prev,
                    propertyType: type as PropertyTypeEnum,
                  }))
                }
              >
                <Icon className="w-6 h-6 mb-2" />
                <span>{type}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Price Range */}
        <div>
          <h4 className="font-bold mb-2">Price Range (Monthly Rent)</h4>
          <Slider
            min={0}
            max={MAX_MONTHLY_RENT}
            step={1000}
            value={[
              localFilters.priceRange[0] ?? 0,
              localFilters.priceRange[1] ?? MAX_MONTHLY_RENT,
            ]}
            onValueChange={(value: any) =>
              setLocalFilters((prev) => ({
                ...prev,
                priceRange: value as [number, number],
              }))
            }
          />
          <div className="flex justify-between mt-2 text-sm text-gray-700">
            <span>{formatCurrency(localFilters.priceRange[0] ?? 0)}</span>
            <span>
              {formatCurrency(localFilters.priceRange[1] ?? MAX_MONTHLY_RENT)}
              {(localFilters.priceRange[1] ?? MAX_MONTHLY_RENT) >= MAX_MONTHLY_RENT ? "+" : ""}
            </span>
          </div>
        </div>

        {/* Beds and Baths */}
        <div className="flex gap-4">
          <div className="flex-1">
            <h4 className="font-bold mb-2">Beds</h4>
            <Select
              value={localFilters.beds || "any"}
              onValueChange={(value) =>
                setLocalFilters((prev) => ({ ...prev, beds: value }))
              }
            >
              <SelectTrigger className="w-full rounded-xl cursor-pointer">
                <SelectValue placeholder="Beds" />
              </SelectTrigger>
              <SelectContent className="bg-white" position="popper" sideOffset={4}>
                <SelectItem className='cursor-pointer' value="any">Any Beds</SelectItem>
                <SelectItem className='cursor-pointer' value="1">1+ bed</SelectItem>
                <SelectItem className='cursor-pointer' value="2">2+ beds</SelectItem>
                <SelectItem className='cursor-pointer' value="3">3+ beds</SelectItem>
                <SelectItem className='cursor-pointer' value="4">4+ beds</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1">
            <h4 className="font-bold mb-2">Baths</h4>
            <Select
              value={localFilters.baths || "any"}
              onValueChange={(value) =>
                setLocalFilters((prev) => ({ ...prev, baths: value }))
              }
            >
              <SelectTrigger className="w-full rounded-xl cursor-pointer">
                <SelectValue placeholder="Baths" />
              </SelectTrigger>
              <SelectContent className="bg-white" position="popper" sideOffset={4}>
                <SelectItem className='cursor-pointer' value="any">Any Baths</SelectItem>
                <SelectItem className='cursor-pointer' value="1">1+ bath</SelectItem>
                <SelectItem className='cursor-pointer' value="2">2+ baths</SelectItem>
                <SelectItem className='cursor-pointer' value="3">3+ baths</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Square Feet */}
        <div>
          <h4 className="font-bold mb-2">Square Feet</h4>
          <Slider
            min={0}
            max={5000}
            step={100}
            value={[
              localFilters.squareFeet[0] ?? 0,
              localFilters.squareFeet[1] ?? 5000,
            ]}
            onValueChange={(value) =>
              setLocalFilters((prev) => ({
                ...prev,
                squareFeet: value as [number, number],
              }))
            }
            className="[&>.bar]:bg-primary-700"
          />
          <div className="flex justify-between mt-2">
            <span>{localFilters.squareFeet[0] ?? 0} sq ft</span>
            <span>{localFilters.squareFeet[1] ?? 5000} sq ft</span>
          </div>
        </div>

        {/* Amenities */}
        <div>
          <h4 className="font-bold mb-2">Amenities</h4>
          <div className="flex flex-wrap gap-2">
            {Object.entries(AmenityIcons).map(([amenity, Icon]) => (
              <button
                type='button'
                key={amenity}
                className={cn(
                  "flex items-center space-x-2 p-2 border rounded-lg",
                  localFilters.amenities.includes(amenity as AmenityEnum)
                    ? "border-black"
                    : "border-gray-200"
                )}
                onClick={() => handleAmenityChange(amenity as AmenityEnum)}
              >
                <Icon className="w-5 h-5 hover:cursor-pointer" />
                <Label className="hover:cursor-pointer">
                  {formatEnumString(amenity)}
                </Label>
              </button>
            ))}
          </div>
        </div>

        {/* Available From */}
        <div>
          <h4 className="font-bold mb-2">Available From</h4>
          <Input
            type="date"
            value={
              localFilters.availableFrom !== "any"
                ? localFilters.availableFrom
                : ""
            }
            onChange={(e) =>
              setLocalFilters((prev) => ({
                ...prev,
                availableFrom: e.target.value ? e.target.value : "any",
              }))
            }
            className="rounded-xl"
          />
        </div>

        {/* Apply and Reset buttons */}
        <div className="flex gap-4 mt-6">
          <Button
            type="button"
            onClick={() => {
              void handleSubmit();
            }}
            className="flex-1 bg-primary-700 text-white rounded-xl cursor-pointer"
          >
            APPLY
          </Button>
          <Button
            onClick={handleReset}
            variant="outline"
            className="flex-1 rounded-xl cursor-pointer"
          >
            Reset Filters
          </Button>
        </div>
      </div>
    </div>
  );
};

export default FiltersFull;
