import { Location, Prisma, PrismaClient } from "@prisma/client";
import { Request, Response } from "express";
import { wktToGeoJSON } from "@terraformer/wkt";
import axios from "axios";
import { Upload } from "@aws-sdk/lib-storage";
import { S3Client } from "@aws-sdk/client-s3";

const prisma = new PrismaClient();

const RADIUS_IN_KM = 50;

const getS3Client = () =>
  new S3Client({
    region: process.env.AWS_REGION,
  });

export const getProperties = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const {
      favoriteIds,
      priceMin,
      priceMax,
      beds,
      baths,
      propertyType,
      squareFeetMin,
      squareFeetMax,
      amenities,
      availableFrom,
      latitude,
      longitude,
      bbox,
      state,
      country,
    } = req.query;

    let whereConditions: Prisma.Sql[] = [];
    let orderByClause: Prisma.Sql = Prisma.sql`ORDER BY p.id ASC`;

    if (favoriteIds) {
      const favoriteIdsArray = (favoriteIds as string).split(",").map(Number);
      whereConditions.push(
        Prisma.sql`p.id IN (${Prisma.join(favoriteIdsArray)})`,
      );
    }

    if (priceMin) {
      whereConditions.push(
        Prisma.sql`p."pricePerMonth" >= ${Number(priceMin)}`,
      );
    }

    if (priceMax) {
      whereConditions.push(
        Prisma.sql`p."pricePerMonth" <= ${Number(priceMax)}`,
      );
    }

    if (beds && beds !== "any") {
      whereConditions.push(Prisma.sql`p.beds >= ${Number(beds)}`);
    }

    if (baths && baths !== "any") {
      whereConditions.push(Prisma.sql`p.baths >= ${Number(baths)}`);
    }

    if (squareFeetMin) {
      whereConditions.push(
        Prisma.sql`p."squareFeet" >= ${Number(squareFeetMin)}`,
      );
    }

    if (squareFeetMax) {
      whereConditions.push(
        Prisma.sql`p."squareFeet" <= ${Number(squareFeetMax)}`,
      );
    }

    if (propertyType && propertyType !== "any") {
      whereConditions.push(
        Prisma.sql`p."propertyType" = ${propertyType}::"PropertyType"`,
      );
    }

    if (amenities && amenities !== "any") {
      const amenitiesArray = (amenities as string)
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean);

      if (amenitiesArray.length > 0) {
        whereConditions.push(
          Prisma.sql`p.amenities @> ${amenitiesArray}::"Amenity"[]`,
        );
      }
    }

    if (availableFrom && availableFrom !== "any") {
      const availableFromDate =
        typeof availableFrom === "string" ? availableFrom : null;

      if (availableFromDate) {
        const date = new Date(availableFromDate);
        if (!Number.isNaN(date.getTime())) {
          whereConditions.push(
            Prisma.sql`EXISTS (
                        SELECT 1 FROM "Lease" l
                        WHERE l."propertyId"=p.id
                        AND  l."startDate"<=${date.toISOString()}
                    )`,
          );
        }
      }
    }

    if (state && typeof state === "string") {
      whereConditions.push(Prisma.sql`LOWER(l.state) = LOWER(${state.trim()})`);
    } else if (country && typeof country === "string") {
      whereConditions.push(
        Prisma.sql`LOWER(l.country) = LOWER(${country.trim()})`,
      );
    } else if (bbox && typeof bbox === "string") {
      const parts = bbox.split(",").map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        const [minLng, minLat, maxLng, maxLat] = parts;
        whereConditions.push(
          Prisma.sql`l.coordinates::geometry && ST_MakeEnvelope(${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326)`,
        );
      }
    } else if (latitude && longitude) {
      const lat = Number.parseFloat(latitude as string);
      const lng = Number.parseFloat(longitude as string);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const searchPoint = Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
        const radiusMeters = RADIUS_IN_KM * 1000;

        whereConditions.push(
          Prisma.sql`ST_DWithin(l.coordinates, ${searchPoint}, ${radiusMeters})`,
        );
        orderByClause = Prisma.sql`ORDER BY ST_Distance(l.coordinates, ${searchPoint}) ASC`;
      }
    }

    const completeQuery = Prisma.sql`
        SELECT 
            p.*,
            json_build_object(
                'id',l.id,
                'address',l.address,
                'city',l.city,
                'state',l.state,
                'country',l.country,
                'postalCode',l."postalCode",
                'coordinates',json_build_object(
                    'longitude',ST_X(l."coordinates"::geometry),
                    'latitude',ST_Y(l."coordinates"::geometry)
                )
            ) as location
        FROM "Property" p
        JOIN "Location" l on p."locationId"= l.id
        ${
          whereConditions.length > 0
            ? Prisma.sql`WHERE ${Prisma.join(whereConditions, " AND ")}`
            : Prisma.empty
        }
        ${orderByClause}
    `;

    const properties = await prisma.$queryRaw(completeQuery);

    res.json(properties);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving properties: ${error.message}` });
  }
};

export const getProperty = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;
    const property = await prisma.property.findUnique({
      where: { id: Number(id) },
      include: {
        location: true,
        manager: {
          select: {
            name: true,
            email: true,
            phoneNumber: true,
          },
        },
      },
    });

    if (property) {
      const coordinates: { coordinates: string }[] = await prisma.$queryRaw`
            SELECT ST_asText(coordinates) as coordinates 
            FROM "Location" 
            WHERE id=${property.location.id}
        `;

      const geoJSON: any = wktToGeoJSON(coordinates[0]?.coordinates || "");
      const longitude = geoJSON.coordinates[0];
      const latitude = geoJSON.coordinates[1];

      const propertyWithCoordinates = {
        ...property,
        location: {
          ...property.location,
          coordinates: {
            longitude,
            latitude,
          },
        },
      };
      res.json(propertyWithCoordinates);
    } else {
      res.status(404).json({ message: "Property not found" });
    }
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving property: ${error.message}` });
  }
};

export const createProperty = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const files = req.files as Express.Multer.File[];
    const {
      address,
      city,
      state,
      country,
      postalCode,
      managerCognitoId,
      ...propertyData
    } = req.body;

    const pricePerMonth = Number(propertyData.pricePerMonth);
    const securityDeposit = Number(propertyData.securityDeposit);
    const beds = Number(propertyData.beds);
    const baths = Number(propertyData.baths);
    const squareFeet = Number(propertyData.squareFeet);

    if (
      !Number.isFinite(pricePerMonth) ||
      pricePerMonth < 1 ||
      !Number.isFinite(securityDeposit) ||
      securityDeposit < 0 ||
      !Number.isInteger(beds) ||
      beds < 0 ||
      beds > 10 ||
      !Number.isInteger(baths) ||
      baths < 1 ||
      baths > 10 ||
      !Number.isInteger(squareFeet) ||
      squareFeet < 1
    ) {
      res.status(400).json({
        message:
          "Invalid property details: rent and square feet must be positive, security deposit cannot be negative, beds must be 0-10, and baths must be whole numbers from 1-10.",
      });
      return;
    }

    const isS3Configured = Boolean(
      process.env.S3_BUCKET_NAME && process.env.AWS_REGION,
    );

    const photoUrls =
      isS3Configured && files?.length
        ? await Promise.all(
            files.map(async (file) => {
              const uploadParams = {
                Bucket: process.env.S3_BUCKET_NAME!,
                Key: `properties/${Date.now()}-${file.originalname}`,
                Body: file.buffer,
                ContentType: file.mimetype,
              };

              const uploadResult = await new Upload({
                client: getS3Client(),
                params: uploadParams,
              }).done();

              return uploadResult.Location || "/singlelisting-2.jpg";
            }),
          )
        : ["/singlelisting-2.jpg"];

    const geocodeAttempts: Array<Record<string, string>> = [
      { street: address, city, state, country, postalcode: postalCode },
      { q: [postalCode, state, country].filter(Boolean).join(", ") },
      { city, state, country },
    ]
      .map((attempt) =>
        Object.fromEntries(
          Object.entries(attempt).filter(
            (entry): entry is [string, string] =>
              typeof entry[1] === "string" && entry[1].trim().length > 0
          )
        )
      )
      .filter((attempt) => Object.keys(attempt).length > 0);

    let coordinates: [number, number] | null = null;
    for (const attempt of geocodeAttempts) {
      const geocodingUrl = `https://nominatim.openstreetmap.org/search?${new URLSearchParams(
        {
          ...attempt,
          format: "json",
          limit: "1",
        },
      ).toString()}`;

      const geocodingResponse = await axios.get(geocodingUrl, {
        headers: {
          "User-Agent": "RentoraApp/1.0 (contact@rentora.local)",
        },
      });

      const match = geocodingResponse.data?.[0];
      if (match?.lon && match?.lat) {
        const parsedLon = Number.parseFloat(match.lon);
        const parsedLat = Number.parseFloat(match.lat);
        if (Number.isFinite(parsedLon) && Number.isFinite(parsedLat)) {
          coordinates = [parsedLon, parsedLat];
          break;
        }
      }
    }

    if (!coordinates) {
      res.status(400).json({
        message:
          "Could not locate this address on the map. Please verify the city, state, postal code, and country.",
      });
      return;
    }

    const [longitude, latitude] = coordinates;

    const parsedAmenities =
      typeof propertyData.amenities === "string"
        ? propertyData.amenities
            .split(",")
            .map((item: string) => item.trim())
            .filter(Boolean)
        : [];
    const amenitiesSet = new Set<string>(parsedAmenities);
    const isPetsAllowed =
      propertyData.isPetsAllowed === "true" || amenitiesSet.has("PetsAllowed");
    const isParkingIncluded =
      propertyData.isParkingIncluded === "true" || amenitiesSet.has("Parking");
    if (isPetsAllowed) amenitiesSet.add("PetsAllowed");
    if (isParkingIncluded) amenitiesSet.add("Parking");

    // Wrap Location insert and Property creation in a single ACID transaction
    // so a failed Property insert never leaves an orphan Location row.
    const newProperty = await prisma.$transaction(async (tx) => {
      const [location] = await tx.$queryRaw<Location[]>`
        INSERT INTO "Location" (address, city, state, country, "postalCode", coordinates)
        VALUES (${address}, ${city}, ${state}, ${country}, ${postalCode}, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
        RETURNING id, address, city, state, country, "postalCode", ST_AsText(coordinates) as coordinates;
      `;

      // Strip legacy applicationFee field if an old client submits it
      const { applicationFee: _ignoredFee, ...safePropertyData } = propertyData;
      return tx.property.create({
        data: {
          ...safePropertyData,
          photoUrls,
          locationId: location.id,
          managerCognitoId,
          amenities: Array.from(amenitiesSet),
          highlights:
            typeof propertyData.highlights === "string"
              ? propertyData.highlights
                  .split(",")
                  .map((item: string) => item.trim())
                  .filter(Boolean)
              : [],
          isPetsAllowed,
          isParkingIncluded,
          pricePerMonth,
          securityDeposit,
          beds,
          baths,
          squareFeet,
        },
        include: {
          location: true,
          manager: true,
        },
      });
    });

    res.status(201).json(newProperty);
  } catch (err: any) {
    res
      .status(500)
      .json({ message: `Error creating property: ${err.message}` });
  }
};

export const getPropertyLeases = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const propertyId = Number(req.params.id);
    const userId = req.user?.id;
    const userRole = req.user?.role?.toLowerCase();

    if (Number.isNaN(propertyId)) {
      res.status(400).json({ message: "Invalid property ID" });
      return;
    }

    if (!userId || !userRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const leases = await prisma.lease.findMany({
      where:
        userRole === "manager"
          ? { propertyId, property: { managerCognitoId: userId } }
          : { propertyId, tenantCognitoId: userId },
      include: {
        tenant: true,
        property: {
          include: {
            location: true,
            manager: {
              select: {
                name: true,
                email: true,
                phoneNumber: true,
              },
            },
          },
        },
      },
    });

    res.json(leases);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving property leases: ${error.message}` });
  }
};
