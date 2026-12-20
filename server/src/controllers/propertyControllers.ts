import { Location, Prisma, PrismaClient } from "@prisma/client";
import { Request, Response } from "express";
import { wktToGeoJSON } from "@terraformer/wkt";
import axios from "axios";
import { Upload } from "@aws-sdk/lib-storage";
import { S3Client } from "@aws-sdk/client-s3";

const prisma = new PrismaClient();

const RADIUS_IN_KM = 1000;

const s3Client = new S3Client({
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
    } = req.query;

    let whereConditions: Prisma.Sql[] = [];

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

    if (latitude && longitude) {
      const lat = Number.parseFloat(latitude as string);
      const lng = Number.parseFloat(longitude as string);
      const degrees = RADIUS_IN_KM / 111; //Converts kilometers to degrees

      whereConditions.push(
        Prisma.sql`ST_DWithin(
                l.coordinates::geometry,
                ST_SetSRID(ST_MakePoint(${lng},${lat}),4326),
                ${degrees}
            )`,
      );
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
    const applicationFee = Number(propertyData.applicationFee);
    const beds = Number(propertyData.beds);
    const baths = Number(propertyData.baths);
    const squareFeet = Number(propertyData.squareFeet);

    if (
      !Number.isFinite(pricePerMonth) ||
      pricePerMonth < 1 ||
      !Number.isFinite(securityDeposit) ||
      securityDeposit < 0 ||
      !Number.isFinite(applicationFee) ||
      applicationFee < 0 ||
      !Number.isInteger(beds) ||
      beds < 0 ||
      beds > 10 ||
      !Number.isFinite(baths) ||
      baths < 0.5 ||
      baths > 10 ||
      !Number.isInteger(squareFeet) ||
      squareFeet < 1
    ) {
      res.status(400).json({
        message:
          "Invalid property details: rent and square feet must be positive, deposits/fees cannot be negative, beds must be 0-10, and baths must be 0.5-10.",
      });
      return;
    }

    const photoUrls = await Promise.all(
      files.map(async (file) => {
        const uploadParams = {
          Bucket: process.env.S3_BUCKET_NAME!,
          Key: `properties/${Date.now()}-${file.originalname}`,
          Body: file.buffer,
          ContentType: file.mimetype,
        };

        const uploadResult = await new Upload({
          client: s3Client,
          params: uploadParams,
        }).done();

        return uploadResult.Location;
      }),
    );

    const geocodingUrl = `https://nominatim.openstreetmap.org/search?${new URLSearchParams(
      {
        street: address,
        city,
        country,
        postalcode: postalCode,
        format: "json",
        limit: "1",
      },
    ).toString()}`;

    const geocodingResponse = await axios.get(geocodingUrl, {
      headers: {
        "User-Agent": "RealEstateApp (justsomedummyemail@gmail.com)",
      },
    });

    const [longitude, latitude] =
      geocodingResponse.data[0]?.lon && geocodingResponse.data[0]?.lat
        ? [
            Number.parseFloat(geocodingResponse.data[0]?.lon),
            Number.parseFloat(geocodingResponse.data[0]?.lat),
          ]
        : [0, 0];

    // create location
    const [location] = await prisma.$queryRaw<Location[]>`
      INSERT INTO "Location" (address, city, state, country, "postalCode", coordinates)
      VALUES (${address}, ${city}, ${state}, ${country}, ${postalCode}, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326))
      RETURNING id, address, city, state, country, "postalCode", ST_AsText(coordinates) as coordinates;
    `;

    // create property
    const newProperty = await prisma.property.create({
      data: {
        ...propertyData,
        photoUrls,
        locationId: location.id,
        managerCognitoId,
        amenities:
          typeof propertyData.amenities === "string"
            ? propertyData.amenities
                .split(",")
                .map((item: string) => item.trim())
                .filter(Boolean)
            : [],
        highlights:
          typeof propertyData.highlights === "string"
            ? propertyData.highlights
                .split(",")
                .map((item: string) => item.trim())
                .filter(Boolean)
            : [],
        isPetsAllowed: propertyData.isPetsAllowed === "true",
        isParkingIncluded: propertyData.isParkingIncluded === "true",
        pricePerMonth,
        securityDeposit,
        applicationFee,
        beds,
        baths,
        squareFeet,
      },
      include: {
        location: true,
        manager: true,
      },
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
        property: true,
      },
    });

    res.json(leases);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error retrieving property leases: ${error.message}` });
  }
};
