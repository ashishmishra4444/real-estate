"use client";

import React, { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useAppSelector } from "@/state/redux";
import { useGetPropertiesQuery } from "@/state/api";
import { Property } from "@/types/prismaTypes";
import { formatCurrency } from "@/lib/utils";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN as string;

const Map = () => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const lastViewRef = useRef<string | null>(null);
  const filters = useAppSelector((state) => state.global.filters);
  const lng = filters.coordinates?.[0] ?? 77.2066;
  const lat = filters.coordinates?.[1] ?? 28.5494;
  const isAreaSearch =
    filters.placeType === "region" || filters.placeType === "country";

  const {
    data: properties,
    isLoading,
    isFetching,
    isError,
  } = useGetPropertiesQuery(filters);

  // Initialize Mapbox map once so it never flashes or recreates on filter/property updates
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = new mapboxgl.Map({
      container,
      style: process.env.NEXT_PUBLIC_MAPBOX_STYLE_URL,
      center: isAreaSearch ? [78.9629, 20.5937] : [lng, lat],
      zoom: isAreaSearch ? 4.5 : 9,
    });

    mapRef.current = map;
    lastViewRef.current = isAreaSearch ? "init" : `city:${lng},${lat}`;

    map.on("styleimagemissing", (e) => {
      if (!map.hasImage(e.id)) {
        // Provide a 1x1 transparent pixel so Mapbox ignores the missing sprite icon
        map.addImage(e.id, {
          width: 1,
          height: 1,
          data: new Uint8Array([0, 0, 0, 0]),
        });
      }
    });

    let lastWidth = container.clientWidth;
    let lastHeight = container.clientHeight;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = Math.round(entry.contentRect.width);
      const nextHeight = Math.round(entry.contentRect.height);
      if (nextWidth === lastWidth && nextHeight === lastHeight) return;
      lastWidth = nextWidth;
      lastHeight = nextHeight;
      map.resize();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      lastViewRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Smoothly flyTo city coordinates when searching a city or neighborhood
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isAreaSearch) return;

    const viewKey = `city:${lng},${lat}`;
    if (lastViewRef.current === viewKey) return;
    lastViewRef.current = viewKey;

    map.flyTo({
      center: [lng, lat],
      zoom: 9,
      essential: true,
    });
  }, [lng, lat, isAreaSearch]);

  // Sync markers in place without tearing down the map canvas, and auto-fit state/country bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    if (!properties) return;

    markersRef.current = properties.map((property) => {
      const marker = createPropertyMarker(property, map);
      const markerElement = marker.getElement();
      const path = markerElement.querySelector("path[fill='#3FB1CE']");
      if (path) path.setAttribute("fill", "#000000");
      return marker;
    });

    if (!isAreaSearch || isFetching) return;

    const areaKey = `area:${filters.placeType}:${filters.location}:${properties
      .map((p) => p.id)
      .join(",")}`;
    if (lastViewRef.current === areaKey) return;

    const isInitialFit = !lastViewRef.current || lastViewRef.current === "init";
    lastViewRef.current = areaKey;

    if (properties.length === 0) {
      map.flyTo({
        center: [78.9629, 20.5937],
        zoom: 4.5,
        essential: true,
      });
    } else if (properties.length === 1) {
      map.flyTo({
        center: [
          properties[0].location.coordinates.longitude,
          properties[0].location.coordinates.latitude,
        ],
        zoom: 11,
        duration: isInitialFit ? 0 : 700,
        essential: true,
      });
    } else {
      const bounds = new mapboxgl.LngLatBounds();
      properties.forEach((property) => {
        bounds.extend([
          property.location.coordinates.longitude,
          property.location.coordinates.latitude,
        ]);
      });
      map.fitBounds(bounds, {
        padding: 60,
        maxZoom: 11,
        duration: isInitialFit ? 0 : 700,
      });
    }
  }, [properties, isAreaSearch, isFetching, filters.placeType, filters.location]);

  return (
    <div className="basis-5/12 grow min-w-0 relative rounded-xl overflow-hidden">
      <div
        className="map-container rounded-xl"
        ref={mapContainerRef}
        style={{
          height: "100%",
          width: "100%",
        }}
      />
      {isLoading && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-white/90 backdrop-blur-sm text-primary-700 text-xs font-medium px-3 py-1.5 rounded-full shadow">
          Loading properties...
        </div>
      )}
      {isError && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-white/95 text-red-600 text-xs font-medium px-3 py-1.5 rounded-full shadow border border-red-200">
          Failed to fetch properties
        </div>
      )}
    </div>
  );
};

const createPropertyMarker = (property: Property, map: mapboxgl.Map) => {
  const thumbUrl = property.photoUrls?.[0] || "/placeholder.jpg";
  const marker = new mapboxgl.Marker()
    .setLngLat([
      property.location.coordinates.longitude,
      property.location.coordinates.latitude,
    ])
    .setPopup(
      new mapboxgl.Popup({ offset: 25 }).setHTML(
        `
        <div class="marker-popup">
          <img src="${thumbUrl}" alt="${property.name}" class="marker-popup-image" onerror="this.src='/placeholder.jpg'" />
          <div>
            <a href="/search/${property.id}" target="_blank" class="marker-popup-title">${property.name}</a>
            <p class="marker-popup-price">
              ${formatCurrency(property.pricePerMonth)}
              <span class="marker-popup-price-unit"> / month</span>
            </p>
          </div>
        </div>
        `
      )
    )
    .addTo(map);
  return marker;
};

export default Map;