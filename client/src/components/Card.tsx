import { formatCurrency } from "@/lib/utils";
import { Bath, Bed, Heart, House, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import React, { useState } from "react";

const Card = ({
  property,
  isFavorite,
  onFavoriteToggle,
  showFavoriteButton = true,
  propertyLink,
}: CardProps) => {
  const [imgSrc, setImgSrc] = useState(
    property.photoUrls?.[0] || "/placeholder.jpg"
  );

  return (
    <div className="bg-white rounded-xl overflow-hidden shadow-md hover:shadow-lg transition-shadow w-full flex flex-col border border-gray-100">
      <div className="relative shrink-0">
        <div className="w-full h-48 relative bg-gray-100">
          <Image
            src={imgSrc}
            alt={property.name}
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            onError={() => setImgSrc("/placeholder.jpg")}
          />
        </div>
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          {property.isPetsAllowed && (
            <span className="bg-white/90 text-gray-900 text-xs font-semibold px-2.5 py-0.5 rounded-full shadow-sm">
              Pets Allowed
            </span>
          )}
          {property.isParkingIncluded && (
            <span className="bg-white/90 text-gray-900 text-xs font-semibold px-2.5 py-0.5 rounded-full shadow-sm">
              Parking Included
            </span>
          )}
        </div>
        {showFavoriteButton && (
          <button
            type="button"
            aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
            className="absolute bottom-3 right-3 bg-white hover:bg-gray-50 rounded-full p-2 shadow-sm cursor-pointer"
            onClick={onFavoriteToggle}
          >
            <Heart
              className={`w-4 h-4 ${
                isFavorite ? "text-red-500 fill-red-500" : "text-gray-600"
              }`}
            />
          </button>
        )}
      </div>

      <div className="p-4 flex flex-col">
        <h2
          className="text-lg font-bold leading-6 h-6 mb-1 line-clamp-1 text-primary-900"
          title={property.name}
        >
          {propertyLink ? (
            <Link
              href={propertyLink}
              className="hover:underline hover:text-blue-600"
            >
              {property.name}
            </Link>
          ) : (
            property.name
          )}
        </h2>
        <p
          className="text-sm leading-5 h-5 text-gray-500 mb-3 line-clamp-1"
          title={`${property?.location?.address}, ${property?.location?.city}`}
        >
          {property?.location?.address}, {property?.location?.city}
        </p>

        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center text-sm whitespace-nowrap shrink-0">
            <Star className="w-4 h-4 text-yellow-400 fill-yellow-400 mr-1 shrink-0" />
            <span className="font-semibold text-gray-900">
              {(property.averageRating ?? 0).toFixed(1)}
            </span>
            <span className="text-gray-500 ml-1 text-xs">
              ({property.numberOfReviews ?? 0})
            </span>
          </div>
          <p className="text-base font-bold text-primary-900 whitespace-nowrap shrink-0">
            {formatCurrency(property.pricePerMonth)}
            <span className="text-gray-500 text-xs font-normal"> /mo</span>
          </p>
        </div>

        <div className="pt-3 border-t border-gray-200 flex items-center justify-between gap-2 text-xs sm:text-sm text-gray-600">
          <span className="flex items-center gap-1 whitespace-nowrap">
            <Bed className="w-4 h-4 text-gray-500 shrink-0" />
            {property.beds} {property.beds === 1 ? "Bed" : "Beds"}
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <Bath className="w-4 h-4 text-gray-500 shrink-0" />
            {property.baths} {property.baths === 1 ? "Bath" : "Baths"}
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <House className="w-4 h-4 text-gray-500 shrink-0" />
            {property.squareFeet.toLocaleString("en-IN")} sqft
          </span>
        </div>
      </div>
    </div>
  );
};

export default Card;