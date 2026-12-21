"use client";

import Card from "@/components/Card";
import Loading from "@/components/Loading";
import { DEFAULT_SEARCH_URL, PropertyTypeEnum, PropertyTypeIcons } from "@/lib/constants";
import {
  useAddFavoritePropertyMutation,
  useGetAuthUserQuery,
  useGetPropertiesQuery,
  useGetTenantQuery,
  useRemoveFavoritePropertyMutation,
} from "@/state/api";
import { Property } from "@/types/prismaTypes";
import { ArrowRight, ChevronDown, ChevronUp, Compass, LayoutGrid, ShieldCheck, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import React, { useMemo, useState } from "react";

const INITIAL_VISIBLE_COUNT = 8;

const CATEGORY_TABS: ("All" | PropertyTypeEnum)[] = [
  "All",
  PropertyTypeEnum.Apartment,
  PropertyTypeEnum.Villa,
  PropertyTypeEnum.Townhouse,
  PropertyTypeEnum.Cottage,
  PropertyTypeEnum.Rooms,
  PropertyTypeEnum.Tinyhouse,
];

const ExplorePage = () => {
  const [selectedCategory, setSelectedCategory] = useState<
    "All" | PropertyTypeEnum
  >("All");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);

  const { data: authUser } = useGetAuthUserQuery();
  const { data: tenant } = useGetTenantQuery(
    authUser?.cognitoInfo?.userId || "",
    {
      skip: !authUser?.cognitoInfo?.userId,
    }
  );
  const [addFavorite] = useAddFavoritePropertyMutation();
  const [removeFavorite] = useRemoveFavoritePropertyMutation();

  const { data: properties, isLoading, isError } = useGetPropertiesQuery({});

  const isTenant = authUser?.userRole?.toString().toLowerCase() === "tenant";

  const handleCategoryChange = (category: "All" | PropertyTypeEnum) => {
    setSelectedCategory(category);
    setVisibleCount(INITIAL_VISIBLE_COUNT);
  };

  const handleFavoriteToggle = async (propertyId: number) => {
    if (!authUser?.cognitoInfo?.userId || !isTenant) return;

    const isFavorite = tenant?.favorites?.some(
      (fav: Property) => fav.id === propertyId
    );

    if (isFavorite) {
      await removeFavorite({
        cognitoId: authUser.cognitoInfo.userId,
        propertyId,
      });
    } else {
      await addFavorite({
        cognitoId: authUser.cognitoInfo.userId,
        propertyId,
      });
    }
  };

  const topRatedProperties = useMemo(() => {
    if (!properties) return [];
    return [...properties]
      .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0))
      .slice(0, 4);
  }, [properties]);

  const filteredProperties = useMemo(() => {
    if (!properties) return [];
    if (selectedCategory === "All") return properties;
    return properties.filter(
      (property) => property.propertyType === selectedCategory
    );
  }, [properties, selectedCategory]);

  const visibleProperties = useMemo(
    () => filteredProperties.slice(0, visibleCount),
    [filteredProperties, visibleCount]
  );

  const remainingCount = Math.max(
    filteredProperties.length - visibleProperties.length,
    0
  );

  if (isLoading) return <Loading />;

  if (isError || !properties) {
    return (
      <div className="max-w-7xl mx-auto px-6 py-20 text-center">
        <h1 className="text-2xl font-bold text-primary-800 mb-3">
          Could not load properties
        </h1>
        <p className="text-gray-600 mb-6">
          Please check that the backend server is running and try again.
        </p>
        <Link
          href={DEFAULT_SEARCH_URL}
          className="inline-flex items-center gap-2 bg-primary-700 text-white px-5 py-2.5 rounded-lg hover:bg-primary-800"
        >
          Go to Search
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-gray-50">
      {/* Hero Banner */}
      <section className="relative shrink-0 h-72 md:h-80 w-full flex items-center overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1600&q=85"
          alt="Modern verified rental residences"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/55 to-black/35" />
        <div className="relative z-10 w-full max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 flex flex-col md:flex-row md:items-end justify-between gap-6 text-white">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary-400 mb-3">
              <ShieldCheck className="w-4 h-4" />
              Verified Collections
            </span>
            <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold mb-3 leading-tight">
              Explore Verified Rental Homes
            </h1>
            <p className="text-gray-200 text-base md:text-lg">
              Browse our highest-rated homes across India and filter real
              listings by property type.
            </p>
          </div>
          <Link
            href={DEFAULT_SEARCH_URL}
            className="inline-flex items-center gap-2 bg-secondary-500 hover:bg-secondary-600 text-white font-semibold px-5 py-3 rounded-lg w-fit transition-colors shadow-lg shrink-0"
          >
            Open Full Map Search
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-12 space-y-14">
        {/* Top Rated Section */}
        <section>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-primary-900 flex items-center gap-2">
                <Star className="w-6 h-6 text-yellow-500 fill-yellow-400" />
                Top-Rated Homes
              </h2>
              <p className="text-gray-600 text-sm mt-1">
                Highest-rated properties based on resident reviews.
              </p>
            </div>
            <Link
              href="/discover"
              className="text-sm font-semibold text-primary-700 hover:underline flex items-center gap-1"
            >
              <Compass className="w-4 h-4" />
              Discover by City
            </Link>
          </div>

          {topRatedProperties.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-500">
              No properties found in the database yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {topRatedProperties.map((property) => (
                <Card
                  key={property.id}
                  property={property}
                  isFavorite={
                    tenant?.favorites?.some(
                      (fav: Property) => fav.id === property.id
                    ) || false
                  }
                  onFavoriteToggle={() => handleFavoriteToggle(property.id)}
                  showFavoriteButton={isTenant}
                  propertyLink={`/search/${property.id}`}
                />
              ))}
            </div>
          )}
        </section>

        {/* Browse by Category Section */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
            <div>
              <h2 className="text-2xl font-bold text-primary-900">
                Browse by Property Type
              </h2>
              <p className="text-gray-600 text-sm mt-1">
                Pick a home style to see matching listings right away.
              </p>
            </div>
            {filteredProperties.length > 0 && (
              <p className="text-sm text-gray-500">
                Showing{" "}
                <span className="font-semibold text-primary-800">
                  {visibleProperties.length}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-primary-800">
                  {filteredProperties.length}
                </span>{" "}
                {filteredProperties.length === 1 ? "home" : "homes"}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2 mb-8">
            {CATEGORY_TABS.map((category) => {
              const isActive = selectedCategory === category;
              const Icon =
                category !== "All" ? PropertyTypeIcons[category] : LayoutGrid;

              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => handleCategoryChange(category)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary-700 text-white border-primary-700"
                      : "bg-white text-gray-700 border-gray-300 hover:bg-gray-100"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {category === "Tinyhouse" ? "Tiny House" : category}
                </button>
              );
            })}
          </div>

          {filteredProperties.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center">
              <p className="text-gray-600 mb-3">
                No listings found for{" "}
                <span className="font-semibold">
                  {selectedCategory === "Tinyhouse"
                    ? "Tiny House"
                    : selectedCategory}
                </span>{" "}
                yet.
              </p>
              <button
                type="button"
                onClick={() => handleCategoryChange("All")}
                className="text-sm font-semibold text-primary-700 hover:underline cursor-pointer"
              >
                Show all properties
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {visibleProperties.map((property) => (
                  <Card
                    key={property.id}
                    property={property}
                    isFavorite={
                      tenant?.favorites?.some(
                        (fav: Property) => fav.id === property.id
                      ) || false
                    }
                    onFavoriteToggle={() => handleFavoriteToggle(property.id)}
                    showFavoriteButton={isTenant}
                    propertyLink={`/search/${property.id}`}
                  />
                ))}
              </div>

              {(remainingCount > 0 || visibleCount > INITIAL_VISIBLE_COUNT) && (
                <div className="flex flex-wrap items-center justify-center gap-3 mt-10">
                  {remainingCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleCount((prev) => prev + INITIAL_VISIBLE_COUNT)
                      }
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-primary-700 hover:bg-primary-800 text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer"
                    >
                      Show More ({remainingCount} remaining)
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  )}
                  {visibleCount > INITIAL_VISIBLE_COUNT && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount(INITIAL_VISIBLE_COUNT)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Show Less
                      <ChevronUp className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default ExplorePage;
