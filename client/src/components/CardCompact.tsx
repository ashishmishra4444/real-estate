import { formatCurrency } from "@/lib/utils";
import { Bath, Bed, Heart, House, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import React, { useState } from "react";

const CardCompact = ({
  property,
  isFavorite,
  onFavoriteToggle,
  showFavoriteButton = true,
  propertyLink,
}: CardCompactProps) => {
  const [imgSrc, setImgSrc] = useState(
    property.photoUrls?.[0] || "/placeholder.jpg"
  );

  return (
    <div className="bg-white rounded-xl overflow-hidden shadow-lg w-full flex min-h-40 mb-5">
      <div className="relative w-1/3 shrink-0 min-h-40">
        <Image
          src={imgSrc}
          alt={property.name}
          fill
          className="object-cover"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          onError={() => setImgSrc("/placeholder.jpg")}
        />
        <div className="absolute bottom-2 left-2 flex gap-1 flex-col">
          {property.isPetsAllowed && (
            <span className="bg-white/80 text-black text-xs font-semibold px-2 py-1 rounded-full w-fit">
              Pets
            </span>
          )}
          {property.isParkingIncluded && (
            <span className="bg-white/80 text-black text-xs font-semibold px-2 py-1 rounded-full w-fit">
              Parking
            </span>
          )}
        </div>
      </div>
      <div className="w-2/3 min-w-0 p-3 xl:p-4 flex flex-col justify-between gap-2">
        <div className="min-w-0">
          <div className="flex justify-between items-start gap-2">
            <h2 className="text-base xl:text-lg font-bold leading-snug mb-1 line-clamp-2 min-w-0">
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
            {showFavoriteButton && (
              <button
                className="bg-white rounded-full p-1 cursor-pointer shrink-0"
                onClick={onFavoriteToggle}
              >
                <Heart
                  className={`w-4 h-4 ${isFavorite ? "text-red-500 fill-red-500" : "text-gray-600"
                    }`}
                />
              </button>
            )}
          </div>
          <p className="text-gray-600 mb-1 text-xs xl:text-sm truncate">
            {property?.location?.address}, {property?.location?.city}
          </p>
          <div className="flex text-xs xl:text-sm items-center">
            <Star className="w-3.5 h-3.5 text-yellow-400 mr-1 shrink-0" />
            <span className="font-semibold">
              {(property.averageRating ?? 0).toFixed(1)}
            </span>
            <span className="text-gray-600 ml-1">
              ({property.numberOfReviews ?? 0})
            </span>
          </div>
        </div>
        <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-1 text-xs xl:text-sm">
          <div className="flex items-center gap-2 text-gray-600">
            <span className="flex items-center whitespace-nowrap">
              <Bed className="w-3.5 h-3.5 xl:w-4 xl:h-4 mr-1 shrink-0" />
              {property.beds}
            </span>
            <span className="flex items-center whitespace-nowrap">
              <Bath className="w-3.5 h-3.5 xl:w-4 xl:h-4 mr-1 shrink-0" />
              {property.baths}
            </span>
            <span className="flex items-center whitespace-nowrap">
              <House className="w-3.5 h-3.5 xl:w-4 xl:h-4 mr-1 shrink-0" />
              {property.squareFeet}
            </span>
          </div>

          <p className="text-sm xl:text-base font-bold whitespace-nowrap">
            {formatCurrency(property.pricePerMonth)}
            <span className="text-gray-600 text-xs font-normal"> /mo</span>
          </p>
        </div>
      </div>
    </div>
  );
};

export default CardCompact; 