import {prisma } from "../library/prisma.js"
import { ListKind, MemberRole, MembershipStatus } from "@prisma/client";

// No one calls this now (as createProjectWithOwner is used in the service) can remove but for now keeping it 
export async function createProject(data: {name: string;}){

  const project = await prisma.project.create({data});

  return project;

}

// Creates the project, its owner and the three starter lists in ONE transaction
export async function createProjectWithOwner(data: { name: string; ownerId: string; stack: string; }) {
  
  const project = await prisma.project.create({
    data: {
      name: data.name,
      members: {
        create: {
          userId: data.ownerId,
          stack: data.stack,
          role: MemberRole.OWNER,
          status: MembershipStatus.ACTIVE,
        },
      },
      lists: {
        create: [
          { name: "To Do", position: 0, kind: ListKind.TODO },
          { name: "In Progress", position: 1, kind: ListKind.IN_PROGRESS },
          { name: "Done", position: 2, kind: ListKind.DONE },
        ],
      },
    },
  });

  return project;
}


export async function findProjectById(projectId: string){
  const project = await prisma.project.findUnique({
      where:{
        id: projectId,
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
  })

  return project;
}

export async function findProjectsByUserId(userId: string){
  const userProjects = await prisma.project.findMany({
    where:{
      members:{
        some:{
          userId,
          status: "ACTIVE",
        },
      },
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
    orderBy:{
      createdAt: "desc",
    }
  })

  return userProjects;
}

export async function updateProject(projectId: string,data:{name?: string; cover?: string | null}){

  const project = await prisma.project.update({
    where:{id: projectId},data
  });

  if (!project) {
    return null;
  }

  return project;
}


// Members, lists, tasks, messages and commits all reference the project with
// ON DELETE RESTRICT, so they have to go first, in one transaction.
export async function deleteProject(projectId: string){
    await prisma.$transaction(async (tx) => {
        // The live database also has a ProjectRepository table (GitHub repo links from the
        // arnav branch) that isn't in this schema yet. Clear it only where it exists.
        const rows = await tx.$queryRaw<{ exists: boolean }[]>`
            SELECT to_regclass('public."ProjectRepository"') IS NOT NULL AS "exists"`;
        if (rows[0]?.exists) {
            await tx.$executeRaw`DELETE FROM "ProjectRepository" WHERE "projectId" = ${projectId}`;
        }
        await tx.mention.deleteMany({ where: { message: { projectId } } });
        await tx.message.deleteMany({ where: { projectId } });
        await tx.task.deleteMany({ where: { projectId } });
        await tx.commit.deleteMany({ where: { projectId } });
        await tx.list.deleteMany({ where: { projectId } });
        await tx.projectMember.deleteMany({ where: { projectId } });
        await tx.project.delete({ where: { id: projectId } });
    });
}
