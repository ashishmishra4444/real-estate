"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import React, { useEffect, useState } from "react";

const FALLBACK_IMAGE = "/singlelisting-2.jpg";

const ImagePreviews = ({ images }: ImagePreviewsProps) => {
  const safeImages = images?.length > 0 ? images : [FALLBACK_IMAGE];
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setCurrentImageIndex(0);
    setFailedImages({});
  }, [images]);

  const handlePrev = () => {
    setCurrentImageIndex((prev) =>
      prev === 0 ? safeImages.length - 1 : prev - 1
    );
  };

  const handleNext = () => {
    setCurrentImageIndex((prev) =>
      prev === safeImages.length - 1 ? 0 : prev + 1
    );
  };

  return (
    <div className="relative h-112.5 w-full overflow-hidden bg-gray-100">
      {safeImages.map((image, index) => {
        const displaySrc = failedImages[index] ? "/placeholder.jpg" : image;
        return (
          <div
            key={`${image}-${index}`}
            className={`absolute inset-0 transition-opacity duration-500 ease-in-out ${
              index === currentImageIndex
                ? "opacity-100"
                : "opacity-0 pointer-events-none"
            }`}
          >
            <Image
              src={displaySrc}
              alt={`Property Image ${index + 1}`}
              fill
              priority={index === 0}
              sizes="100vw"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [index]: true }))
              }
              className="object-cover cursor-pointer transition-transform duration-500 ease-in-out"
            />
          </div>
        );
      })}
      {safeImages.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-3 top-1/2 transform -translate-y-1/2 bg-primary-700/75 hover:bg-primary-800 p-2 rounded-full focus:outline-none focus:ring focus:ring-secondary-300 cursor-pointer"
            aria-label="Previous image"
          >
            <ChevronLeft className="text-white" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-3 top-1/2 transform -translate-y-1/2 bg-primary-700/75 hover:bg-primary-800 p-2 rounded-full focus:outline-none focus:ring focus:ring-secondary-300 cursor-pointer"
            aria-label="Next image"
          >
            <ChevronRight className="text-white" />
          </button>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/50 text-white text-xs px-3 py-1 rounded-full">
            {currentImageIndex + 1} / {safeImages.length}
          </div>
        </>
      )}
    </div>
  );
};

export default ImagePreviews;