"use client";

import {
  ALL_INDIA_SEARCH_URL,
  DEFAULT_SEARCH_URL,
} from "@/lib/constants";
import {
  ArrowRight,
  Building2,
  Castle,
  Dumbbell,
  MapPin,
  PawPrint,
  Users,
  Wifi,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import React from "react";

const FEATURED_CITIES = [
  {
    name: "Bengaluru",
    region: "Karnataka",
    description: "Designer apartments and gated townships in Indiranagar & Whitefield.",
    coordinates: "77.6412,12.9719",
    imageSrc:
      "https://images.unsplash.com/photo-1600566753376-12c8ab7fb75b?auto=format&fit=crop&w=1200&q=80",
  },
  {
    name: "Mumbai",
    region: "Maharashtra",
    description: "Coastal luxury suites and residences in Bandra West and Pali Hill.",
    coordinates: "72.8347,19.0607",
    imageSrc:
      "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80",
  },
  {
    name: "New Delhi",
    region: "Delhi NCR",
    description: "Spacious builder floors and condos across South Delhi, Gurugram & Noida.",
    coordinates: "77.2066,28.5494",
    imageSrc:
      "https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?auto=format&fit=crop&w=1200&q=80",
  },
  {
    name: "Hyderabad",
    region: "Telangana",
    description: "Contemporary villas and family homes around Jubilee Hills and HITEC City.",
    coordinates: "78.4071,17.4319",
    imageSrc:
      "https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1200&q=80",
  },
  {
    name: "Bhubaneswar",
    region: "Odisha",
    description: "Modern gated apartments near Patia, Infocity, and Cuttack twin city.",
    coordinates: "85.8189,20.3533",
    imageSrc:
      "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80",
  },
  {
    name: "Jaipur",
    region: "Rajasthan",
    description: "Sunlit sandstone villas and serene homes in Malviya Nagar.",
    coordinates: "75.813,26.8549",
    imageSrc:
      "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=80",
  },
];

const LIFESTYLE_PICKS = [
  {
    title: "Modern Apartments",
    description: "Low-maintenance city apartments ready for move-in.",
    href: `${DEFAULT_SEARCH_URL}&propertyType=Apartment`,
    icon: Building2,
  },
  {
    title: "Spacious Villas",
    description: "Private standalone homes with extra space and comfort.",
    href: `${DEFAULT_SEARCH_URL}&propertyType=Villa`,
    icon: Castle,
  },
  {
    title: "Work-From-Home Ready",
    description: "Listings equipped with WiFi and high-speed internet.",
    href: `${DEFAULT_SEARCH_URL}&amenities=HighSpeedInternet,WiFi`,
    icon: Wifi,
  },
  {
    title: "Fitness & Pool Living",
    description: "Properties with on-site gyms and swimming pools.",
    href: `${DEFAULT_SEARCH_URL}&amenities=Gym,Pool`,
    icon: Dumbbell,
  },
  {
    title: "Family-Friendly (3+ Beds)",
    description: "Roomy homes with three or more bedrooms for families.",
    href: `${DEFAULT_SEARCH_URL}&beds=3`,
    icon: Users,
  },
  {
    title: "Pet-Friendly & Parking",
    description: "Homes that welcome pets and include dedicated parking.",
    href: `${DEFAULT_SEARCH_URL}&amenities=PetsAllowed,Parking`,
    icon: PawPrint,
  },
];

const DiscoverPage = () => {
  return (
    <div className="w-full min-h-screen bg-gray-50">
      {/* Hero Banner */}
      <section className="relative shrink-0 h-72 md:h-80 w-full flex items-center justify-center overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1600&q=85"
          alt="Discover cities and neighborhoods across India"
          fill
          sizes="100vw"
          className="object-cover object-center"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/50 to-black/65" />
        <div className="relative z-10 text-center text-white max-w-3xl px-6">
          <h1 className="text-3xl md:text-5xl font-bold mb-3">
            Discover Your Next Neighborhood
          </h1>
          <p className="text-gray-100 text-base md:text-lg mb-6">
            Explore curated Indian cities from metros to emerging hubs, or pick
            a lifestyle filter to find homes that fit how you live.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href={ALL_INDIA_SEARCH_URL}
              className="inline-flex items-center gap-2 bg-secondary-500 hover:bg-secondary-600 text-white font-semibold px-5 py-2.5 rounded-lg transition-colors shadow-lg"
            >
              Browse All Listings
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/explore"
              className="inline-flex items-center gap-2 bg-white/15 hover:bg-white/25 text-white border border-white/40 font-semibold px-5 py-2.5 rounded-lg transition-colors"
            >
              Top-Rated Homes
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-14 space-y-16">
        {/* City Cards */}
        <section>
          <div className="mb-8">
            <h2 className="text-2xl md:text-3xl font-bold text-primary-900">
              Explore by City
            </h2>
            <p className="text-gray-600 mt-1">
              Select a city to open the interactive map centered on that area.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURED_CITIES.map((city) => {
              const params = new URLSearchParams({
                location: city.name,
                coordinates: city.coordinates,
              });

              return (
                <Link
                  key={city.name}
                  href={`/search?${params.toString()}`}
                  className="group bg-white rounded-xl overflow-hidden shadow-md hover:shadow-xl transition-shadow border border-gray-100 flex flex-col"
                >
                  <div className="relative h-48 w-full overflow-hidden">
                    <Image
                      src={city.imageSrc}
                      alt={city.name}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-300"
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-4 text-white">
                      <div className="flex items-center gap-1 text-xs text-gray-200">
                        <MapPin className="w-3.5 h-3.5" />
                        {city.region}
                      </div>
                      <h3 className="text-xl font-bold">{city.name}</h3>
                    </div>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <p className="text-sm text-gray-600">{city.description}</p>
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 group-hover:text-secondary-600">
                      Search homes in {city.name}
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Lifestyle Cards */}
        <section>
          <div className="mb-8">
            <h2 className="text-2xl md:text-3xl font-bold text-primary-900">
              Browse by Lifestyle
            </h2>
            <p className="text-gray-600 mt-1">
              Start with pre-applied search filters tailored to what matters
              most.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {LIFESTYLE_PICKS.map((pick) => {
              const Icon = pick.icon;
              return (
                <Link
                  key={pick.title}
                  href={pick.href}
                  className="group bg-white rounded-xl p-6 border border-gray-200 shadow-sm hover:shadow-md hover:border-primary-400 transition-all flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="w-11 h-11 rounded-lg bg-primary-700 text-white flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-primary-900 mb-1.5">
                      {pick.title}
                    </h3>
                    <p className="text-sm text-gray-600">{pick.description}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 group-hover:text-secondary-600">
                    Explore listings
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

export default DiscoverPage;
